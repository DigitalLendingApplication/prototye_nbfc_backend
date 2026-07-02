import { z } from "zod";
import mongoose from "mongoose";
import { LoanAccount } from "../models/LoanAccount";
import { RepaymentEntry } from "../models/RepaymentEntry";
import { RepaymentSchedule } from "../models/RepaymentSchedule";
import { createAuditLog } from "../models/AuditLog";
import { AppError } from "../utils/AppError";
import { InstalmentStatus, LoanStatus, PaymentMode } from "../types/enums";
import { markOverdueInstalments } from "./scheduleService";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const recordPaymentSchema = z.object({
  paidAmount: z.number().positive(),
  paidDate: z.coerce.date(),
  paymentMode: z.enum([
    PaymentMode.NEFT,
    PaymentMode.UPI,
    PaymentMode.CASH,
    PaymentMode.CHEQUE,
    PaymentMode.OTHER,
  ]),
  paymentReference: z.string().optional(),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export interface PaymentRecord {
  _id: string;
  instalmentNo: number;
  dueDate: string;
  emiAmount: number;
  paidAmount: number;
  paidDate: string;
  paymentMode: string;
  paymentReference?: string;
  status: InstalmentStatus;
  recordedAt: string;
}

export async function recordInstalmentPayment(
  loanAccountId: string,
  instalmentNo: number,
  input: RecordPaymentInput,
  userId: string
) {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(loanAccountId);
  if (!loan) throw new AppError("Loan not found", 404);
  if (loan.status !== LoanStatus.ACTIVE) {
    throw new AppError("Payments can only be recorded on active loans", 400);
  }

  await markOverdueInstalments(loanAccountId);

  const activeSchedule = await RepaymentSchedule.findOne({
    loanAccountId: loan._id,
    isActive: true,
  });
  if (!activeSchedule) {
    throw new AppError("No active repayment schedule found", 400);
  }

  const entry = await RepaymentEntry.findOne({
    loanAccountId: loan._id,
    scheduleId: activeSchedule._id,
    instalmentNo,
  });

  if (!entry) throw new AppError("Instalment not found", 404);
  if (
    entry.status === InstalmentStatus.PAID ||
    entry.status === InstalmentStatus.WAIVED
  ) {
    throw new AppError("Instalment is already fully paid", 400);
  }

  const maxPayable = round2(entry.emiAmount + (entry.lateFeeAmount ?? 0));
  if (input.paidAmount > maxPayable) {
    throw new AppError(
      `Paid amount cannot exceed total due of ${maxPayable}`,
      400
    );
  }

  const before = {
    status: entry.status,
    paidAmount: entry.paidAmount,
  };

  const isFullyPaid = input.paidAmount >= maxPayable;
  entry.paidAmount = input.paidAmount;
  entry.paidDate = input.paidDate;
  entry.paymentMode = input.paymentMode;
  entry.paymentReference = input.paymentReference;
  entry.recordedBy = new mongoose.Types.ObjectId(userId);
  entry.recordedAt = new Date();
  entry.status = isFullyPaid
    ? InstalmentStatus.PAID
    : InstalmentStatus.PARTIAL;

  await entry.save();

  if (isFullyPaid) {
    loan.outstandingPrincipal = entry.outstandingPrincipalAfter;
    loan.totalPrincipalPaid += entry.principalComponent;
    loan.totalInterestPaid += entry.interestComponent;
    if (entry.tdsAmount) {
      loan.totalTdsDeducted += entry.tdsAmount;
    }

    const remainingUnpaid = await RepaymentEntry.countDocuments({
      loanAccountId: loan._id,
      scheduleId: activeSchedule._id,
      status: {
        $in: [
          InstalmentStatus.PENDING,
          InstalmentStatus.OVERDUE,
          InstalmentStatus.PARTIAL,
        ],
      },
    });

    if (remainingUnpaid === 0) {
      loan.status = LoanStatus.CLOSED;
      loan.outstandingPrincipal = 0;
    }

    await loan.save();
  }

  await createAuditLog({
    entityType: "repayment_entry",
    entityId: entry._id,
    action: "payment_recorded",
    performedBy: new mongoose.Types.ObjectId(userId),
    before,
    after: {
      instalmentNo: entry.instalmentNo,
      paidAmount: entry.paidAmount,
      status: entry.status,
      paymentMode: entry.paymentMode,
    },
    metadata: { loanAccountId, accountNumber: loan.accountNumber },
  });

  return {
    instalment: {
      _id: entry._id.toString(),
      instalmentNo: entry.instalmentNo,
      status: entry.status,
      paidAmount: entry.paidAmount,
      paidDate: entry.paidDate.toISOString(),
      paymentMode: entry.paymentMode,
      paymentReference: entry.paymentReference,
    },
    loan: {
      outstandingPrincipal: loan.outstandingPrincipal,
      status: loan.status,
    },
  };
}

export async function getLoanPayments(
  loanAccountId: string
): Promise<PaymentRecord[]> {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const loanOid = new mongoose.Types.ObjectId(loanAccountId);

  const entries = await RepaymentEntry.find({
    loanAccountId: loanOid,
    status: { $in: [InstalmentStatus.PAID, InstalmentStatus.PARTIAL] },
    paidDate: { $exists: true },
  })
    .sort({ paidDate: -1, instalmentNo: -1 })
    .limit(100);

  return entries.map((e) => ({
    _id: e._id.toString(),
    instalmentNo: e.instalmentNo,
    dueDate: e.dueDate.toISOString(),
    emiAmount: e.emiAmount,
    paidAmount: e.paidAmount!,
    paidDate: e.paidDate!.toISOString(),
    paymentMode: e.paymentMode!,
    paymentReference: e.paymentReference,
    status: e.status,
    recordedAt: (e.recordedAt ?? e.updatedAt).toISOString(),
  }));
}
