import mongoose from "mongoose";
import { LoanAccount } from "../models/LoanAccount";
import { LoanDocument } from "../models/LoanDocument";
import { LoanProduct } from "../models/LoanProduct";
import { Client } from "../models/Client";
import { RepaymentSchedule } from "../models/RepaymentSchedule";
import { RepaymentEntry } from "../models/RepaymentEntry";
import { AppError } from "../utils/AppError";
import { LoanDocumentType } from "../types/enums";
import {
  generateKfsPdf,
  generateLoanAgreementPdf,
  generateSanctionLetterPdf,
  getPublicLoanDocUrl,
  LoanDocumentContext,
} from "./documentEngine";

const DOCUMENT_LABELS: Record<LoanDocumentType, string> = {
  [LoanDocumentType.SANCTION_LETTER]: "Sanction Letter",
  [LoanDocumentType.KFS]: "Key Fact Statement (KFS)",
  [LoanDocumentType.LOAN_AGREEMENT]: "Loan Agreement / Note",
};

function formatCharge(
  charge: { type: string; value: number },
  prefix = ""
): string {
  if (charge.value === 0) return "Nil";
  if (charge.type === "percentage") return `${charge.value}%${prefix}`;
  return `₹${charge.value.toLocaleString("en-IN")}${prefix}`;
}

async function buildDocumentContext(
  loanId: string
): Promise<LoanDocumentContext> {
  const loan = await LoanAccount.findById(loanId);
  if (!loan) throw new AppError("Loan not found", 404);

  const [client, product, schedule, firstEntry] = await Promise.all([
    Client.findById(loan.clientId),
    LoanProduct.findById(loan.productId),
    RepaymentSchedule.findOne({ loanAccountId: loan._id, isActive: true }),
    RepaymentEntry.findOne({ loanAccountId: loan._id, instalmentNo: 1 }),
  ]);

  if (!client) throw new AppError("Client not found", 404);
  if (!product) throw new AppError("Product not found", 404);
  if (!schedule) {
    throw new AppError("Repayment schedule required before generating documents", 400);
  }

  const emiAmount = firstEntry?.emiAmount ?? 0;
  const sanctionDate = loan.sanctionDate ?? new Date();

  return {
    accountNumber: loan.accountNumber,
    productName: product.name,
    productCode: product.productCode,
    clientName: client.fullName,
    clientCode: client.clientCode,
    clientType: client.clientType,
    businessName: client.businessName,
    pan: client.pan,
    mobile: client.mobile,
    address: client.address.current,
    sanctionedAmount: loan.sanctionedAmount,
    interestRate: loan.interestRate,
    interestMethod: loan.interestMethod,
    tenureMonths: loan.tenureMonths,
    firstEmiDate: loan.firstEmiDate!.toISOString(),
    maturityDate: loan.maturityDate!.toISOString(),
    emiAmount,
    totalPayable: schedule.totalPayable,
    totalInterest: schedule.totalInterest,
    processingFee: loan.processingFee,
    processingFeeGst: loan.processingFeeGst,
    sanctionDate: sanctionDate.toISOString(),
    tdsApplicable: loan.tdsApplicable,
    tdsRate: loan.tdsRate,
    prepaymentPenalty: formatCharge(product.prepaymentPenalty, " of outstanding principal"),
    latePaymentCharge: formatCharge(
      { type: product.latePaymentCharge.type, value: product.latePaymentCharge.value },
      product.latePaymentCharge.type === "per_month" ? " per month overdue" : ""
    ),
  };
}

async function saveDocumentRecord(
  loanId: string,
  documentType: LoanDocumentType,
  fileName: string,
  userId: string
) {
  const loanOid = new mongoose.Types.ObjectId(loanId);

  const lastVersion = await LoanDocument.findOne({
    loanAccountId: loanOid,
    documentType,
  })
    .sort({ version: -1 })
    .select("version");

  const version = (lastVersion?.version ?? 0) + 1;
  const fileUrl = getPublicLoanDocUrl(loanId, fileName);

  return LoanDocument.create({
    loanAccountId: loanOid,
    documentType,
    fileName,
    fileUrl,
    mimeType: "application/pdf",
    generatedBy: new mongoose.Types.ObjectId(userId),
    generatedAt: new Date(),
    version,
  });
}

export async function generateAllLoanDocuments(
  loanId: string,
  userId: string
) {
  const ctx = await buildDocumentContext(loanId);
  const results = [];

  const generators: {
    type: LoanDocumentType;
    fn: (ctx: LoanDocumentContext, id: string) => Promise<{ fileName: string }>;
  }[] = [
    { type: LoanDocumentType.SANCTION_LETTER, fn: generateSanctionLetterPdf },
    { type: LoanDocumentType.KFS, fn: generateKfsPdf },
    { type: LoanDocumentType.LOAN_AGREEMENT, fn: generateLoanAgreementPdf },
  ];

  for (const { type, fn } of generators) {
    const { fileName } = await fn(ctx, loanId);
    const doc = await saveDocumentRecord(loanId, type, fileName, userId);
    results.push({
      _id: doc._id.toString(),
      documentType: type,
      label: DOCUMENT_LABELS[type],
      fileName: doc.fileName,
      fileUrl: doc.fileUrl,
      version: doc.version,
      generatedAt: doc.generatedAt.toISOString(),
    });
  }

  return results;
}

export async function listLoanDocuments(loanId: string) {
  if (!mongoose.Types.ObjectId.isValid(loanId)) {
    throw new AppError("Loan not found", 404);
  }

  const docs = await LoanDocument.find({
    loanAccountId: new mongoose.Types.ObjectId(loanId),
  }).sort({ documentType: 1, version: -1 });

  const latestByType = new Map<string, (typeof docs)[0]>();
  for (const doc of docs) {
    if (!latestByType.has(doc.documentType)) {
      latestByType.set(doc.documentType, doc);
    }
  }

  return Array.from(latestByType.values()).map((doc) => ({
    _id: doc._id.toString(),
    documentType: doc.documentType,
    label: DOCUMENT_LABELS[doc.documentType as LoanDocumentType],
    fileName: doc.fileName,
    fileUrl: doc.fileUrl,
    version: doc.version,
    generatedAt: doc.generatedAt.toISOString(),
  }));
}

export { DOCUMENT_LABELS };
