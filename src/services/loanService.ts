import { z } from "zod";
import mongoose from "mongoose";
import { LoanAccount, ILoanAccount } from "../models/LoanAccount";
import { Client } from "../models/Client";
import { LoanProduct, ILoanProduct } from "../models/LoanProduct";
import { createAuditLog } from "../models/AuditLog";
import { AppError } from "../utils/AppError";
import { generateAccountNumber } from "../utils/accountNumber";
import { validateLoanTerms } from "../utils/loanValidation";
import {
  calculateProcessingFee,
  calculateProcessingFeeGst,
} from "../utils/chargeUtils";
import { InterestMethod, InstalmentStatus, LoanStatus, ProductStatus, UserRole, ClientType } from "../types/enums";
import { PaginatedResponse } from "../types";
import { createScheduleForLoan, getLoanSchedule } from "./scheduleService";
import { generateAllLoanDocuments } from "./loanDocumentService";
import { RepaymentEntry } from "../models/RepaymentEntry";

const loanFieldsSchema = z.object({
  clientId: z.string().min(1),
  productId: z.string().min(1),
  sanctionedAmount: z.number().positive(),
  interestRate: z.number().min(0.01).max(99.99),
  tenureMonths: z.number().int().min(1),
  firstEmiDate: z.coerce.date(),
  processingFee: z.number().min(0).optional(),
  processingFeeGst: z.number().min(0).optional(),
});

export const createLoanSchema = loanFieldsSchema;
export const updateLoanSchema = loanFieldsSchema.partial();

export const overrideLoanSchema = z
  .object({
    sanctionedAmount: z.number().positive().optional(),
    interestRate: z.number().min(0.01).max(99.99).optional(),
    tenureMonths: z.number().int().min(1).optional(),
    reason: z.string().min(3),
  })
  .superRefine((data, ctx) => {
    if (
      data.sanctionedAmount === undefined &&
      data.interestRate === undefined &&
      data.tenureMonths === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field must be overridden",
        path: ["reason"],
      });
    }
  });

export type OverrideLoanInput = z.infer<typeof overrideLoanSchema>;

export type CreateLoanInput = z.infer<typeof createLoanSchema>;
export type UpdateLoanInput = z.infer<typeof updateLoanSchema>;

export interface LoanListItem {
  _id: string;
  accountNumber: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  productId: string;
  productCode: string;
  productName: string;
  sanctionedAmount: number;
  interestRate: number;
  tenureMonths: number;
  status: LoanStatus;
  firstEmiDate?: string;
  createdAt: string;
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

function refId(value: unknown): string {
  if (typeof value === "object" && value !== null && "_id" in value) {
    return String((value as { _id: mongoose.Types.ObjectId })._id);
  }
  return String(value);
}

function toLoanDetail(loan: ILoanAccount) {
  const obj = loan.toObject();
  return {
    ...obj,
    _id: loan._id.toString(),
    clientId: refId(loan.clientId),
    productId: refId(loan.productId),
    createdBy: loan.createdBy.toString(),
    sanctionedBy: loan.sanctionedBy?.toString(),
  };
}

async function loadProductAndClient(clientId: string, productId: string) {
  if (!mongoose.Types.ObjectId.isValid(clientId)) {
    throw new AppError("Client not found", 404);
  }
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    throw new AppError("Product not found", 404);
  }

  const [client, product] = await Promise.all([
    Client.findById(clientId),
    LoanProduct.findById(productId),
  ]);

  if (!client || !client.isActive) throw new AppError("Client not found", 404);
  if (!product || product.status !== ProductStatus.ACTIVE) {
    throw new AppError("Product not found or inactive", 404);
  }

  const allowed = product.allowedClientTypes?.length
    ? product.allowedClientTypes
    : product.productCode === "BL"
      ? [ClientType.BUSINESS]
      : product.productCode === "PL"
        ? [ClientType.INDIVIDUAL]
        : [ClientType.INDIVIDUAL, ClientType.BUSINESS];

  if (!allowed.includes(client.clientType)) {
    const labels = allowed.join(" or ");
    throw new AppError(
      `${product.name} is only available for ${labels} clients.`,
      400
    );
  }

  return { client, product };
}

function resolveProcessingFees(
  product: ILoanProduct,
  sanctionedAmount: number,
  input: { processingFee?: number; processingFeeGst?: number }
) {
  const feeConfig = product.processingFee;
  const processingFee =
    input.processingFee !== undefined
      ? input.processingFee
      : calculateProcessingFee(sanctionedAmount, feeConfig);
  const processingFeeGst =
    input.processingFeeGst !== undefined
      ? input.processingFeeGst
      : calculateProcessingFeeGst(processingFee, feeConfig.gstApplicable ?? false);
  return { processingFee, processingFeeGst };
}

export async function createLoan(input: CreateLoanInput, userId: string) {
  const { client, product } = await loadProductAndClient(
    input.clientId,
    input.productId
  );

  validateLoanTerms(product, input);

  const { processingFee, processingFeeGst } = resolveProcessingFees(
    product,
    input.sanctionedAmount,
    input
  );

  const accountNumber = await generateAccountNumber(product.productCode);

  const loan = await LoanAccount.create({
    accountNumber,
    clientId: client._id,
    productId: product._id,
    productCode: product.productCode,
    sanctionedAmount: input.sanctionedAmount,
    interestRate: input.interestRate,
    interestMethod: product.interestMethod as InterestMethod,
    tenureMonths: input.tenureMonths,
    firstEmiDate: input.firstEmiDate,
    maturityDate: addMonths(input.firstEmiDate, input.tenureMonths),
    processingFee,
    processingFeeGst,
    status: LoanStatus.DRAFT,
    outstandingPrincipal: input.sanctionedAmount,
    tdsApplicable: product.tdsApplicable ?? false,
    tdsRate: product.tdsApplicable
      ? (product.tdsRateOverride ?? 10)
      : 0,
    createdBy: userId,
  });

  await createAuditLog({
    entityType: "loan_account",
    entityId: loan._id,
    action: "draft_created",
    performedBy: new mongoose.Types.ObjectId(userId),
    after: {
      accountNumber: loan.accountNumber,
      sanctionedAmount: loan.sanctionedAmount,
      status: loan.status,
      processingFee,
      processingFeeGst,
    },
  });

  return toLoanDetail(loan);
}

export async function listLoans(params: {
  page?: number;
  limit?: number;
  status?: LoanStatus | "overdue";
  productCode?: string;
  clientId?: string;
  search?: string;
  sanctionDateFrom?: Date;
  sanctionDateTo?: Date;
  createdFrom?: Date;
  createdTo?: Date;
  amountMin?: number;
  amountMax?: number;
  sortBy?: "createdAt" | "sanctionDate" | "sanctionedAmount" | "accountNumber";
  sortOrder?: "asc" | "desc";
}): Promise<PaginatedResponse<LoanListItem>> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 50));
  const skip = (page - 1) * limit;

  const match: Record<string, unknown> = {};

  if (params.status === "overdue") {
    const overdueEntries = await RepaymentEntry.distinct("loanAccountId", {
      status: InstalmentStatus.OVERDUE,
    });
    match._id = { $in: overdueEntries };
    match.status = LoanStatus.ACTIVE;
  } else if (params.status) {
    match.status = params.status;
  }
  if (params.productCode) match.productCode = params.productCode.toUpperCase();
  if (params.clientId) {
    if (mongoose.Types.ObjectId.isValid(params.clientId)) {
      match.clientId = new mongoose.Types.ObjectId(params.clientId);
    }
  }
  if (params.amountMin !== undefined || params.amountMax !== undefined) {
    const amountFilter: Record<string, number> = {};
    if (params.amountMin !== undefined) amountFilter.$gte = params.amountMin;
    if (params.amountMax !== undefined) amountFilter.$lte = params.amountMax;
    match.sanctionedAmount = amountFilter;
  }
  if (params.sanctionDateFrom || params.sanctionDateTo) {
    const sanctionFilter: Record<string, Date> = {};
    if (params.sanctionDateFrom) sanctionFilter.$gte = params.sanctionDateFrom;
    if (params.sanctionDateTo) {
      const end = new Date(params.sanctionDateTo);
      end.setHours(23, 59, 59, 999);
      sanctionFilter.$lte = end;
    }
    match.sanctionDate = sanctionFilter;
  }
  if (params.createdFrom || params.createdTo) {
    const createdFilter: Record<string, Date> = {};
    if (params.createdFrom) createdFilter.$gte = params.createdFrom;
    if (params.createdTo) {
      const end = new Date(params.createdTo);
      end.setHours(23, 59, 59, 999);
      createdFilter.$lte = end;
    }
    match.createdAt = createdFilter;
  }

  const pipeline: mongoose.PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: "clients",
        localField: "clientId",
        foreignField: "_id",
        as: "client",
      },
    },
    { $unwind: "$client" },
    {
      $lookup: {
        from: "loanproducts",
        localField: "productId",
        foreignField: "_id",
        as: "product",
      },
    },
    { $unwind: "$product" },
  ];

  if (params.search?.trim()) {
    const term = params.search.trim();
    pipeline.push({
      $match: {
        $or: [
          { accountNumber: { $regex: term, $options: "i" } },
          { "client.fullName": { $regex: term, $options: "i" } },
          { "client.clientCode": { $regex: term, $options: "i" } },
        ],
      },
    });
  }

  const sortField = params.sortBy ?? "createdAt";
  const sortDir = params.sortOrder === "asc" ? 1 : -1;
  const sortStage: Record<string, 1 | -1> = { [sortField]: sortDir };

  const countPipeline = [...pipeline, { $count: "total" }];
  const dataPipeline = [
    ...pipeline,
    { $sort: sortStage },
    { $skip: skip },
    { $limit: limit },
  ];

  const [countResult, rows] = await Promise.all([
    LoanAccount.aggregate(countPipeline),
    LoanAccount.aggregate(dataPipeline),
  ]);

  const total = countResult[0]?.total ?? 0;

  const items: LoanListItem[] = rows.map((row) => ({
    _id: row._id.toString(),
    accountNumber: row.accountNumber,
    clientId: row.clientId.toString(),
    clientName: row.client.fullName,
    clientCode: row.client.clientCode,
    productId: row.productId.toString(),
    productCode: row.productCode,
    productName: row.product.name,
    sanctionedAmount: row.sanctionedAmount,
    interestRate: row.interestRate,
    tenureMonths: row.tenureMonths,
    status: row.status,
    firstEmiDate: row.firstEmiDate?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getLoanById(id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(id)
    .populate("clientId", "fullName clientCode pan clientType")
    .populate("productId", "name productCode interestMethod");

  if (!loan) throw new AppError("Loan not found", 404);

  const populated = loan.toObject();
  const clientDoc =
    populated.clientId && typeof populated.clientId === "object"
      ? populated.clientId
      : null;
  const productDoc =
    populated.productId && typeof populated.productId === "object"
      ? populated.productId
      : null;

  return {
    ...toLoanDetail(loan),
    client: clientDoc,
    product: productDoc,
  };
}

export async function updateLoan(
  id: string,
  input: UpdateLoanInput,
  userId: string
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(id);
  if (!loan) throw new AppError("Loan not found", 404);
  if (loan.status !== LoanStatus.DRAFT) {
    throw new AppError("Only draft loans can be edited", 400);
  }

  const productId = input.productId ?? loan.productId.toString();
  const clientId = input.clientId ?? loan.clientId.toString();
  const { product } = await loadProductAndClient(clientId, productId);

  const terms = {
    sanctionedAmount: input.sanctionedAmount ?? loan.sanctionedAmount,
    interestRate: input.interestRate ?? loan.interestRate,
    tenureMonths: input.tenureMonths ?? loan.tenureMonths,
  };
  validateLoanTerms(product, terms);

  const before = loan.toObject();

  if (input.clientId) loan.clientId = new mongoose.Types.ObjectId(input.clientId);
  if (input.productId) {
    loan.productId = product._id;
    loan.productCode = product.productCode;
    loan.interestMethod = product.interestMethod as InterestMethod;
  }
  if (input.sanctionedAmount !== undefined) {
    loan.sanctionedAmount = input.sanctionedAmount;
    loan.outstandingPrincipal = input.sanctionedAmount;
  }
  if (input.interestRate !== undefined) loan.interestRate = input.interestRate;
  if (input.tenureMonths !== undefined) loan.tenureMonths = input.tenureMonths;
  if (input.firstEmiDate !== undefined) {
    loan.firstEmiDate = input.firstEmiDate;
    loan.maturityDate = addMonths(input.firstEmiDate, loan.tenureMonths);
  }
  if (input.processingFee !== undefined) loan.processingFee = input.processingFee;
  if (input.processingFeeGst !== undefined) {
    loan.processingFeeGst = input.processingFeeGst;
  }

  await loan.save();

  await createAuditLog({
    entityType: "loan_account",
    entityId: loan._id,
    action: "draft_updated",
    performedBy: new mongoose.Types.ObjectId(userId),
    before: { sanctionedAmount: before.sanctionedAmount },
    after: { sanctionedAmount: loan.sanctionedAmount },
  });

  return getLoanById(id);
}

export async function overrideLoan(
  id: string,
  input: OverrideLoanInput,
  userId: string,
  userRole: UserRole
) {
  if (userRole !== UserRole.ADMIN && userRole !== UserRole.MANAGER) {
    throw new AppError("Only managers and admins can override loan terms", 403);
  }

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(id);
  if (!loan) throw new AppError("Loan not found", 404);
  if (loan.status !== LoanStatus.DRAFT) {
    throw new AppError("Overrides are only allowed on draft loans", 400);
  }

  const product = await LoanProduct.findById(loan.productId);
  if (!product) throw new AppError("Product not found", 404);

  const updates: Partial<{
    sanctionedAmount: number;
    interestRate: number;
    tenureMonths: number;
  }> = {};

  if (input.sanctionedAmount !== undefined) {
    updates.sanctionedAmount = input.sanctionedAmount;
  }
  if (input.interestRate !== undefined) {
    updates.interestRate = input.interestRate;
  }
  if (input.tenureMonths !== undefined) {
    updates.tenureMonths = input.tenureMonths;
  }

  validateLoanTerms(product, {
    sanctionedAmount: updates.sanctionedAmount ?? loan.sanctionedAmount,
    interestRate: updates.interestRate ?? loan.interestRate,
    tenureMonths: updates.tenureMonths ?? loan.tenureMonths,
  });

  const overrideEntries: ILoanAccount["overrides"] = [];

  if (input.sanctionedAmount !== undefined) {
    overrideEntries.push({
      field: "sanctionedAmount",
      productDefault: loan.sanctionedAmount,
      sanctionedValue: input.sanctionedAmount,
      overriddenBy: new mongoose.Types.ObjectId(userId),
      overriddenAt: new Date(),
      reason: input.reason,
    });
    loan.sanctionedAmount = input.sanctionedAmount;
    loan.outstandingPrincipal = input.sanctionedAmount;
  }
  if (input.interestRate !== undefined) {
    overrideEntries.push({
      field: "interestRate",
      productDefault: loan.interestRate,
      sanctionedValue: input.interestRate,
      overriddenBy: new mongoose.Types.ObjectId(userId),
      overriddenAt: new Date(),
      reason: input.reason,
    });
    loan.interestRate = input.interestRate;
  }
  if (input.tenureMonths !== undefined) {
    overrideEntries.push({
      field: "tenureMonths",
      productDefault: loan.tenureMonths,
      sanctionedValue: input.tenureMonths,
      overriddenBy: new mongoose.Types.ObjectId(userId),
      overriddenAt: new Date(),
      reason: input.reason,
    });
    loan.tenureMonths = input.tenureMonths;
    if (loan.firstEmiDate) {
      loan.maturityDate = addMonths(loan.firstEmiDate, input.tenureMonths);
    }
  }

  loan.overrides.push(...overrideEntries);
  await loan.save();

  await createAuditLog({
    entityType: "loan_account",
    entityId: loan._id,
    action: "terms_overridden",
    performedBy: new mongoose.Types.ObjectId(userId),
    metadata: { reason: input.reason, fields: overrideEntries.map((o) => o.field) },
  });

  return getLoanById(id);
}

export async function sanctionLoan(id: string, userId: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(id);
  if (!loan) throw new AppError("Loan not found", 404);
  if (loan.status !== LoanStatus.DRAFT) {
    throw new AppError("Only draft loans can be sanctioned", 400);
  }
  if (!loan.firstEmiDate) {
    throw new AppError("First EMI date is required before sanction", 400);
  }

  const product = await LoanProduct.findById(loan.productId);
  if (!product) throw new AppError("Product not found", 404);

  validateLoanTerms(product, {
    sanctionedAmount: loan.sanctionedAmount,
    interestRate: loan.interestRate,
    tenureMonths: loan.tenureMonths,
  });

  const { summary } = await createScheduleForLoan(loan, userId);

  loan.status = LoanStatus.ACTIVE;
  loan.sanctionDate = new Date();
  loan.sanctionedBy = new mongoose.Types.ObjectId(userId);
  loan.outstandingPrincipal = loan.sanctionedAmount;
  loan.maturityDate = addMonths(loan.firstEmiDate, loan.tenureMonths);
  await loan.save();

  const documents = await generateAllLoanDocuments(id, userId);

  await createAuditLog({
    entityType: "loan_account",
    entityId: loan._id,
    action: "sanctioned",
    performedBy: new mongoose.Types.ObjectId(userId),
    after: {
      status: loan.status,
      totalPayable: summary.totalPayable,
      totalInterest: summary.totalInterest,
      documentsGenerated: documents.map((d) => d.documentType),
    },
  });

  return {
    ...(await getLoanById(id)),
    documents,
  };
}

export { getLoanSchedule };
