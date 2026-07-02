import mongoose from "mongoose";
import { ILoanAccount, LoanAccount } from "../models/LoanAccount";
import { LoanProduct } from "../models/LoanProduct";
import { RepaymentSchedule } from "../models/RepaymentSchedule";
import { RepaymentEntry } from "../models/RepaymentEntry";
import { generateRepaymentSchedule, scheduleSummary } from "./emiEngine";
import { InstalmentStatus } from "../types/enums";
import { PaginatedResponse } from "../types";
import { calculateLateFee } from "../utils/chargeUtils";

export async function createScheduleForLoan(
  loan: ILoanAccount,
  userId: string
) {
  if (!loan.firstEmiDate) {
    throw new Error("First repayment date is required to generate schedule");
  }

  const product = await LoanProduct.findById(loan.productId);
  const repaymentType = product?.repaymentType ?? "emi_principal_interest";

  const rows = generateRepaymentSchedule({
    principal: loan.sanctionedAmount,
    annualRate: loan.interestRate,
    tenureMonths: loan.tenureMonths,
    firstEmiDate: loan.firstEmiDate,
    method: loan.interestMethod,
    repaymentType,
  });

  const summary = scheduleSummary(rows);
  const tdsRate = loan.tdsApplicable ? loan.tdsRate : 0;

  await RepaymentSchedule.updateMany(
    { loanAccountId: loan._id, isActive: true },
    { isActive: false }
  );

  const lastSchedule = await RepaymentSchedule.findOne({
    loanAccountId: loan._id,
  })
    .sort({ version: -1 })
    .select("version");

  const version = (lastSchedule?.version ?? 0) + 1;

  const schedule = await RepaymentSchedule.create({
    loanAccountId: loan._id,
    version,
    generatedBy: userId,
    totalInstalments: summary.totalInstalments,
    totalPayable: summary.totalPayable,
    totalInterest: summary.totalInterest,
    isActive: true,
  });

  const entries = rows.map((row) => {
    const tdsAmount =
      tdsRate > 0
        ? Math.round(row.interestComponent * (tdsRate / 100) * 100) / 100
        : 0;
    return {
      scheduleId: schedule._id,
      loanAccountId: loan._id,
      clientId: loan.clientId,
      instalmentNo: row.instalmentNo,
      dueDate: row.dueDate,
      emiAmount: row.emiAmount,
      principalComponent: row.principalComponent,
      interestComponent: row.interestComponent,
      outstandingPrincipalAfter: row.outstandingPrincipalAfter,
      status: InstalmentStatus.PENDING,
      tdsAmount,
      tdsRate: tdsRate > 0 ? tdsRate : undefined,
    };
  });

  await RepaymentEntry.insertMany(entries);

  return { schedule, summary };
}

export async function markOverdueInstalments(loanAccountId: string) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const pending = await RepaymentEntry.find({
    loanAccountId: new mongoose.Types.ObjectId(loanAccountId),
    status: InstalmentStatus.PENDING,
    dueDate: { $lt: now },
  });

  if (pending.length === 0) return;

  const loan = await LoanAccount.findById(loanAccountId);
  if (!loan) return;

  const product = await LoanProduct.findById(loan.productId);
  const lateConfig = product?.latePaymentCharge;

  for (const entry of pending) {
    entry.status = InstalmentStatus.OVERDUE;
    if (lateConfig && lateConfig.value > 0) {
      entry.lateFeeAmount = calculateLateFee(lateConfig, entry.dueDate, now);
    }
    await entry.save();
  }

  // Refresh late fees on already-overdue instalments (per_day accrual)
  if (lateConfig?.type === "per_day" && lateConfig.value > 0) {
    const overdue = await RepaymentEntry.find({
      loanAccountId: new mongoose.Types.ObjectId(loanAccountId),
      status: InstalmentStatus.OVERDUE,
    });
    for (const entry of overdue) {
      entry.lateFeeAmount = calculateLateFee(lateConfig, entry.dueDate, now);
      await entry.save();
    }
  }
}

export async function getLoanSchedule(
  loanAccountId: string,
  params: { page?: number; limit?: number }
): Promise<
  PaginatedResponse<{
    _id: string;
    instalmentNo: number;
    dueDate: string;
    emiAmount: number;
    principalComponent: number;
    interestComponent: number;
    outstandingPrincipalAfter: number;
    status: InstalmentStatus;
    paidAmount?: number;
    paidDate?: string;
    paymentMode?: string;
    paymentReference?: string;
    tdsAmount?: number;
    tdsRate?: number;
    lateFeeAmount?: number;
  }> & {
    summary?: {
      totalPayable: number;
      totalInterest: number;
      totalInstalments: number;
      version: number;
    };
  }
> {
  await markOverdueInstalments(loanAccountId);

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 50));
  const skip = (page - 1) * limit;

  const loanOid = new mongoose.Types.ObjectId(loanAccountId);

  const activeSchedule = await RepaymentSchedule.findOne({
    loanAccountId: loanOid,
    isActive: true,
  });

  if (!activeSchedule) {
    return {
      items: [],
      total: 0,
      page,
      limit,
      totalPages: 0,
    };
  }

  const filter = {
    loanAccountId: loanOid,
    scheduleId: activeSchedule._id,
  };

  const [entries, total] = await Promise.all([
    RepaymentEntry.find(filter)
      .sort({ instalmentNo: 1 })
      .skip(skip)
      .limit(limit),
    RepaymentEntry.countDocuments(filter),
  ]);

  return {
    items: entries.map((e) => ({
      _id: e._id.toString(),
      instalmentNo: e.instalmentNo,
      dueDate: e.dueDate.toISOString(),
      emiAmount: e.emiAmount,
      principalComponent: e.principalComponent,
      interestComponent: e.interestComponent,
      outstandingPrincipalAfter: e.outstandingPrincipalAfter,
      status: e.status,
      paidAmount: e.paidAmount,
      paidDate: e.paidDate?.toISOString(),
      paymentMode: e.paymentMode,
      paymentReference: e.paymentReference,
      tdsAmount: e.tdsAmount,
      tdsRate: e.tdsRate,
      lateFeeAmount: e.lateFeeAmount,
    })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    summary: {
      totalPayable: activeSchedule.totalPayable,
      totalInterest: activeSchedule.totalInterest,
      totalInstalments: activeSchedule.totalInstalments,
      version: activeSchedule.version,
    },
  };
}
