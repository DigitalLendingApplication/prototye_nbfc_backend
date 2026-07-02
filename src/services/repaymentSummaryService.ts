import mongoose from "mongoose";
import { LoanAccount } from "../models/LoanAccount";
import { LoanProduct } from "../models/LoanProduct";
import { RepaymentEntry } from "../models/RepaymentEntry";
import { RepaymentSchedule } from "../models/RepaymentSchedule";
import { AuditLog, createAuditLog } from "../models/AuditLog";
import { LoanNote } from "../models/LoanNote";
import { AppError } from "../utils/AppError";
import { InstalmentStatus, LoanStatus, UserRole } from "../types/enums";
import { round2 } from "../utils/chargeUtils";
import { markOverdueInstalments } from "./scheduleService";

export interface RepaymentSummaryResult {
  trackStatus: "on_track" | "overdue" | "closed" | "written_off";
  overdueCount: number;
  maxDaysOverdue: number;
  nextInstalment: {
    instalmentNo: number;
    dueDate: string;
    emiAmount: number;
    lateFeeAmount: number;
    totalDue: number;
    daysUntilDue: number;
  } | null;
  outstandingBreakdown: {
    principal: number;
    pendingInterest: number;
    lateFees: number;
    totalPayableToday: number;
  };
  totalPaid: {
    principal: number;
    interest: number;
    total: number;
    instalmentCount: number;
  };
  scheduleVersion: number | null;
}

export interface ForeclosurePreviewResult {
  principalOutstanding: number;
  pendingInterest: number;
  prepaymentPenalty: number;
  prepaymentPenaltyNote: string;
  totalPayoff: number;
  asOfDate: string;
}

export interface LoanNoteResult {
  _id: string;
  text: string;
  createdByName: string;
  createdAt: string;
}

export interface AuditEntryResult {
  _id: string;
  action: string;
  performedByName: string;
  performedAt: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

function daysBetween(a: Date, b: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  const aDay = new Date(a); aDay.setHours(0, 0, 0, 0);
  const bDay = new Date(b); bDay.setHours(0, 0, 0, 0);
  return Math.floor((bDay.getTime() - aDay.getTime()) / msPerDay);
}

export async function getRepaymentSummary(loanAccountId: string): Promise<RepaymentSummaryResult> {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(loanAccountId);
  if (!loan) throw new AppError("Loan not found", 404);

  if (loan.status === LoanStatus.DRAFT || loan.status === LoanStatus.CLOSED || loan.status === LoanStatus.WRITTEN_OFF) {
    const trackStatus =
      loan.status === LoanStatus.CLOSED
        ? "closed"
        : loan.status === LoanStatus.WRITTEN_OFF
        ? "written_off"
        : "on_track";
    return {
      trackStatus,
      overdueCount: 0,
      maxDaysOverdue: 0,
      nextInstalment: null,
      outstandingBreakdown: { principal: loan.outstandingPrincipal, pendingInterest: 0, lateFees: 0, totalPayableToday: loan.outstandingPrincipal },
      totalPaid: { principal: loan.totalPrincipalPaid, interest: loan.totalInterestPaid, total: round2(loan.totalPrincipalPaid + loan.totalInterestPaid), instalmentCount: 0 },
      scheduleVersion: null,
    };
  }

  await markOverdueInstalments(loanAccountId);

  const loanOid = new mongoose.Types.ObjectId(loanAccountId);
  const activeSchedule = await RepaymentSchedule.findOne({ loanAccountId: loanOid, isActive: true });

  const [allEntries, paidEntries] = await Promise.all([
    RepaymentEntry.find({ loanAccountId: loanOid }).sort({ instalmentNo: 1 }),
    RepaymentEntry.find({ loanAccountId: loanOid, status: { $in: [InstalmentStatus.PAID, InstalmentStatus.PARTIAL] } }),
  ]);

  const now = new Date();

  const overdueEntries = allEntries.filter((e) => e.status === InstalmentStatus.OVERDUE);
  const overdueCount = overdueEntries.length;
  const maxDaysOverdue = overdueEntries.reduce((max, e) => {
    const days = daysBetween(e.dueDate, now);
    return Math.max(max, days);
  }, 0);

  const unpaidEntries = allEntries.filter((e) =>
    e.status === InstalmentStatus.PENDING ||
    e.status === InstalmentStatus.OVERDUE ||
    e.status === InstalmentStatus.PARTIAL
  );

  const nextInstalment = unpaidEntries.length > 0 ? unpaidEntries[0] : null;
  const nextInstalmentResult = nextInstalment
    ? {
        instalmentNo: nextInstalment.instalmentNo,
        dueDate: nextInstalment.dueDate.toISOString(),
        emiAmount: nextInstalment.emiAmount,
        lateFeeAmount: nextInstalment.lateFeeAmount ?? 0,
        totalDue: round2(nextInstalment.emiAmount + (nextInstalment.lateFeeAmount ?? 0)),
        daysUntilDue: daysBetween(now, nextInstalment.dueDate),
      }
    : null;

  const pendingInterest = round2(
    unpaidEntries.reduce((sum, e) => {
      const alreadyPaid = e.paidAmount ?? 0;
      const interestOwed = Math.max(0, e.interestComponent - alreadyPaid);
      return sum + interestOwed;
    }, 0)
  );

  const lateFees = round2(
    overdueEntries.reduce((sum, e) => sum + (e.lateFeeAmount ?? 0), 0)
  );

  const totalPayableToday = round2(loan.outstandingPrincipal + pendingInterest + lateFees);

  const instalmentCount = paidEntries.length;

  // DRAFT / CLOSED / WRITTEN_OFF are handled by the early return above.
  // At this point loan.status is ACTIVE or SANCTIONED.
  const trackStatus: RepaymentSummaryResult["trackStatus"] =
    overdueCount > 0 ? "overdue" : "on_track";

  return {
    trackStatus,
    overdueCount,
    maxDaysOverdue,
    nextInstalment: nextInstalmentResult,
    outstandingBreakdown: {
      principal: loan.outstandingPrincipal,
      pendingInterest,
      lateFees,
      totalPayableToday,
    },
    totalPaid: {
      principal: loan.totalPrincipalPaid,
      interest: loan.totalInterestPaid,
      total: round2(loan.totalPrincipalPaid + loan.totalInterestPaid),
      instalmentCount,
    },
    scheduleVersion: activeSchedule?.version ?? null,
  };
}

export async function getForeclosurePreview(loanAccountId: string): Promise<ForeclosurePreviewResult> {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(loanAccountId);
  if (!loan) throw new AppError("Loan not found", 404);
  if (loan.status !== LoanStatus.ACTIVE) {
    throw new AppError("Foreclosure preview is only available for active loans", 400);
  }

  const product = await LoanProduct.findById(loan.productId);

  const loanOid = new mongoose.Types.ObjectId(loanAccountId);
  const unpaidEntries = await RepaymentEntry.find({
    loanAccountId: loanOid,
    status: { $in: [InstalmentStatus.PENDING, InstalmentStatus.OVERDUE, InstalmentStatus.PARTIAL] },
  });

  const principalOutstanding = loan.outstandingPrincipal;

  const pendingInterest = round2(
    unpaidEntries.reduce((sum, e) => {
      const alreadyPaid = e.paidAmount ?? 0;
      const owned = Math.max(0, e.interestComponent - alreadyPaid);
      return sum + owned;
    }, 0)
  );

  let prepaymentPenalty = 0;
  let prepaymentPenaltyNote = "No prepayment penalty";

  if (product?.prepaymentPenalty && product.prepaymentPenalty.value > 0) {
    const config = product.prepaymentPenalty;
    if (config.type === "percentage") {
      prepaymentPenalty = round2((principalOutstanding * config.value) / 100);
      prepaymentPenaltyNote = `${config.value}% of outstanding principal`;
    } else {
      prepaymentPenalty = round2(config.value);
      prepaymentPenaltyNote = `Flat ₹${config.value}`;
    }
  }

  const totalPayoff = round2(principalOutstanding + pendingInterest + prepaymentPenalty);

  return {
    principalOutstanding,
    pendingInterest,
    prepaymentPenalty,
    prepaymentPenaltyNote,
    totalPayoff,
    asOfDate: new Date().toISOString(),
  };
}

export async function writeOffLoan(
  loanAccountId: string,
  userId: string,
  userRole: UserRole,
  reason: string
) {
  if (userRole !== UserRole.ADMIN && userRole !== UserRole.MANAGER) {
    throw new AppError("Only managers and admins can write off loans", 403);
  }
  if (!reason || reason.trim().length < 5) {
    throw new AppError("A reason of at least 5 characters is required", 400);
  }

  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const loan = await LoanAccount.findById(loanAccountId);
  if (!loan) throw new AppError("Loan not found", 404);
  if (loan.status !== LoanStatus.ACTIVE) {
    throw new AppError("Only active loans can be written off", 400);
  }

  loan.status = LoanStatus.WRITTEN_OFF;
  await loan.save();

  await createAuditLog({
    entityType: "loan_account",
    entityId: loan._id,
    action: "written_off",
    performedBy: new mongoose.Types.ObjectId(userId),
    metadata: { reason, accountNumber: loan.accountNumber },
  });

  return { status: loan.status, accountNumber: loan.accountNumber };
}

export async function getLoanNotes(loanAccountId: string): Promise<LoanNoteResult[]> {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const notes = await LoanNote.find({
    loanAccountId: new mongoose.Types.ObjectId(loanAccountId),
  })
    .sort({ createdAt: -1 })
    .populate<{ createdBy: { fullName: string } }>("createdBy", "fullName")
    .limit(200);

  return notes.map((n) => ({
    _id: n._id.toString(),
    text: n.text,
    createdByName: (n.createdBy as unknown as { fullName: string })?.fullName ?? "Unknown",
    createdAt: n.createdAt.toISOString(),
  }));
}

export async function addLoanNote(
  loanAccountId: string,
  userId: string,
  text: string
): Promise<LoanNoteResult> {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }
  if (!text || text.trim().length === 0) {
    throw new AppError("Note text cannot be empty", 400);
  }

  const loan = await LoanAccount.findById(loanAccountId);
  if (!loan) throw new AppError("Loan not found", 404);

  const note = await LoanNote.create({
    loanAccountId: new mongoose.Types.ObjectId(loanAccountId),
    text: text.trim(),
    createdBy: new mongoose.Types.ObjectId(userId),
  });

  const populated = await LoanNote.findById(note._id)
    .populate<{ createdBy: { fullName: string } }>("createdBy", "fullName");

  return {
    _id: note._id.toString(),
    text: note.text,
    createdByName: (populated?.createdBy as unknown as { fullName: string })?.fullName ?? "Unknown",
    createdAt: note.createdAt.toISOString(),
  };
}

export async function getLoanAuditTrail(loanAccountId: string): Promise<AuditEntryResult[]> {
  if (!mongoose.Types.ObjectId.isValid(loanAccountId)) {
    throw new AppError("Loan not found", 404);
  }

  const loanOid = new mongoose.Types.ObjectId(loanAccountId);

  // Find repayment entry IDs for this loan to include repayment audit logs
  const entryIds = await RepaymentEntry.distinct("_id", { loanAccountId: loanOid });

  const entries = await AuditLog.find({
    $or: [
      { entityType: "loan_account", entityId: loanOid },
      { entityType: "repayment_entry", entityId: { $in: entryIds } },
    ],
  })
    .sort({ performedAt: -1 })
    .limit(200)
    .populate<{ performedBy: { fullName: string } }>("performedBy", "fullName");

  return entries.map((e) => ({
    _id: e._id.toString(),
    action: e.action,
    performedByName: (e.performedBy as unknown as { fullName: string })?.fullName ?? "System",
    performedAt: e.performedAt.toISOString(),
    before: e.before,
    after: e.after,
    metadata: e.metadata,
  }));
}
