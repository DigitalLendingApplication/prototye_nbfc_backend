import { Client } from "../models/Client";
import { LoanAccount } from "../models/LoanAccount";
import { RepaymentEntry } from "../models/RepaymentEntry";
import { InstalmentStatus, LoanStatus } from "../types/enums";
import { markOverdueInstalments } from "./scheduleService";

export interface DashboardSummary {
  activeLoans: number;
  totalClients: number;
  outstandingPrincipal: number;
  overdueInstalments: number;
  recentSanctions: {
    _id: string;
    accountNumber: string;
    clientName: string;
    sanctionedAmount: number;
    sanctionDate: string;
  }[];
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const activeLoans = await LoanAccount.find({
    status: LoanStatus.ACTIVE,
  }).select("_id");

  for (const loan of activeLoans) {
    await markOverdueInstalments(loan._id.toString());
  }

  const [
    activeLoanCount,
    totalClients,
    outstandingAgg,
    overdueCount,
    recentLoans,
  ] = await Promise.all([
    LoanAccount.countDocuments({ status: LoanStatus.ACTIVE }),
    Client.countDocuments({ isActive: true }),
    LoanAccount.aggregate([
      { $match: { status: LoanStatus.ACTIVE } },
      { $group: { _id: null, total: { $sum: "$outstandingPrincipal" } } },
    ]),
    RepaymentEntry.countDocuments({ status: InstalmentStatus.OVERDUE }),
    LoanAccount.aggregate([
      {
        $match: {
          status: LoanStatus.ACTIVE,
          sanctionDate: { $exists: true },
        },
      },
      { $sort: { sanctionDate: -1 } },
      { $limit: 5 },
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
        $project: {
          accountNumber: 1,
          sanctionedAmount: 1,
          sanctionDate: 1,
          clientName: "$client.fullName",
        },
      },
    ]),
  ]);

  return {
    activeLoans: activeLoanCount,
    totalClients,
    outstandingPrincipal: outstandingAgg[0]?.total ?? 0,
    overdueInstalments: overdueCount,
    recentSanctions: recentLoans.map((row) => ({
      _id: row._id.toString(),
      accountNumber: row.accountNumber,
      clientName: row.clientName,
      sanctionedAmount: row.sanctionedAmount,
      sanctionDate: row.sanctionDate.toISOString(),
    })),
  };
}
