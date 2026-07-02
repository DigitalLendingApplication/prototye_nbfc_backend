import { connectDatabase, disconnectDatabase } from "../config/database";
import { env } from "../config/env";
import { User } from "../models/User";
import { Client } from "../models/Client";
import { LoanAccount } from "../models/LoanAccount";
import { LoanProduct } from "../models/LoanProduct";
import { RepaymentEntry } from "../models/RepaymentEntry";
import { seedAdmin } from "../services/authService";
import { seedProducts } from "../services/loanProductService";
import { createClient } from "../services/clientService";
import { createLoan, sanctionLoan } from "../services/loanService";
import { recordInstalmentPayment } from "../services/paymentService";
import { markOverdueInstalments } from "../services/scheduleService";
import {
  BankAccountType,
  ClientType,
  IncomeSlab,
  PaymentMode,
} from "../types/enums";

const SEED_PAN_PREFIX = "SDEM";

function seedPan(index: number): string {
  return `${SEED_PAN_PREFIX}${String(index).padStart(4, "0")}A`;
}

const INDIVIDUAL_NAMES = [
  "Rahul Sharma",
  "Priya Patel",
  "Amit Kumar",
  "Sneha Reddy",
  "Vikram Singh",
  "Ananya Iyer",
  "Karan Mehta",
  "Divya Nair",
  "Rohan Gupta",
  "Meera Joshi",
  "Arjun Desai",
  "Kavya Rao",
];

const BUSINESS_NAMES = [
  { fullName: "Rajesh Verma", business: "Verma Electronics Pvt Ltd" },
  { fullName: "Suresh Agarwal", business: "Agarwal Traders LLP" },
  { fullName: "Lakshmi Krishnan", business: "Krishnan Textiles" },
  { fullName: "Mohit Bansal", business: "Bansal Logistics Services" },
  { fullName: "Pooja Shah", business: "Shah Pharma Distributors" },
  { fullName: "Deepak Malhotra", business: "Malhotra Construction Co" },
  { fullName: "Neha Chopra", business: "Chopra IT Solutions" },
  { fullName: "Sanjay Khanna", business: "Khanna Auto Parts" },
];
const DEMO_COUNT = Number(process.env.DEMO_COUNT ?? "20");

function monthsAgo(months: number): Date {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  d.setDate(5);
  d.setHours(0, 0, 0, 0);
  return d;
}

function monthsFromNow(months: number): Date {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  d.setDate(5);
  d.setHours(0, 0, 0, 0);
  return d;
}

function dobForAge(age: number): Date {
  const d = new Date();
  d.setFullYear(d.getFullYear() - age);
  d.setMonth(6);
  d.setDate(15);
  return d;
}

async function ensurePrerequisites() {
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD && env.ADMIN_NAME) {
    await seedAdmin(env.ADMIN_EMAIL, env.ADMIN_PASSWORD, env.ADMIN_NAME);
  }
  await seedProducts();
}

async function getAdminUserId(): Promise<string> {
  const admin = await User.findOne({ email: env.ADMIN_EMAIL?.toLowerCase() });
  if (!admin) {
    throw new Error("Admin user not found. Run npm run seed:admin first.");
  }
  return admin._id.toString();
}

async function isAlreadySeeded(): Promise<boolean> {
  const count = await Client.countDocuments({
    pan: { $regex: `^${SEED_PAN_PREFIX}` },
  });
  return count >= DEMO_COUNT;
}

async function seedClients(userId: string) {
  const created: { id: string; type: ClientType; index: number }[] = [];

  for (let i = 1; i <= DEMO_COUNT; i++) {
    const isBusiness = i > 12;
    const business = isBusiness ? BUSINESS_NAMES[i - 13] : null;

    const client = await createClient(
      {
        fullName: isBusiness ? business!.fullName : INDIVIDUAL_NAMES[i - 1],
        dateOfBirth: dobForAge(isBusiness ? 42 : 28 + (i % 10)),
        pan: seedPan(i),
        aadhaar: `1000${String(i).padStart(8, "0")}`,
        clientType: isBusiness ? ClientType.BUSINESS : ClientType.INDIVIDUAL,
        businessName: business?.business,
        gstin: isBusiness ? `27AABCU${String(9600 + i)}A1Z5` : undefined,
        mobile: `91000${String(i).padStart(5, "0")}`,
        email: `demo${i}@captree.test`,
        address: {
          current: `${100 + i}, MG Road, Bengaluru, Karnataka 560001`,
          permanent: `${200 + i}, Park Street, Bengaluru, Karnataka 560002`,
        },
        incomeSlab:
          i % 4 === 0
            ? IncomeSlab.ABOVE_10L
            : i % 3 === 0
              ? IncomeSlab.FROM_5L_TO_10L
              : IncomeSlab.FROM_2_5L_TO_5L,
        tdsExemptionSubmitted: !isBusiness && i % 5 === 0,
        bankDetails: {
          accountNumber: `50100${String(i).padStart(6, "0")}`,
          ifsc: "HDFC0001234",
          accountType: isBusiness ? BankAccountType.CURRENT : BankAccountType.SAVINGS,
        },
        onboardingDate: monthsAgo(3 + (i % 6)),
        cibilScore: 680 + (i % 120),
      },
      userId
    );

    created.push({
      id: client._id,
      type: isBusiness ? ClientType.BUSINESS : ClientType.INDIVIDUAL,
      index: i,
    });
  }

  return created;
}

async function seedLoans(
  clients: { id: string; type: ClientType; index: number }[],
  userId: string
) {
  const [pl, bl] = await Promise.all([
    LoanProduct.findOne({ productCode: "PL" }),
    LoanProduct.findOne({ productCode: "BL" }),
  ]);

  if (!pl || !bl) {
    throw new Error("Loan products not found. Run npm run seed:products first.");
  }

  const stats = {
    draft: 0,
    active: 0,
    paymentsRecorded: 0,
    loansWithOverdue: 0,
  };

  for (const client of clients) {
    const isBusiness = client.type === ClientType.BUSINESS;
    const product = isBusiness ? bl : pl;
    const i = client.index;

    const isDraft = i <= 6;
    const amount = isBusiness
      ? 500000 + (i % 5) * 250000
      : 150000 + (i % 8) * 50000;
    const tenure = [12, 24, 36][i % 3];
    const firstEmiDate = isDraft ? monthsFromNow(1) : monthsAgo(6 - (i % 4));

    const loan = await createLoan(
      {
        clientId: client.id,
        productId: product._id.toString(),
        sanctionedAmount: amount,
        interestRate: product.rateDefault,
        tenureMonths: tenure,
        firstEmiDate,
        processingFee: Math.round(amount * 0.01),
        processingFeeGst: 0,
      },
      userId
    );

    if (isDraft) {
      stats.draft++;
      continue;
    }

    await sanctionLoan(loan._id as string, userId);
    stats.active++;

    const loanDoc = await LoanAccount.findById(loan._id);
    if (!loanDoc) continue;

    // Pay 1–3 EMIs for most active loans (skip every 5th)
    if (i % 5 !== 0) {
      const paymentsToRecord = 1 + (i % 3);
      for (let emi = 1; emi <= paymentsToRecord; emi++) {
        const entry = await RepaymentEntry.findOne({
          loanAccountId: loanDoc._id,
          instalmentNo: emi,
        });
        if (!entry) continue;

        await recordInstalmentPayment(
          loanDoc._id.toString(),
          emi,
          {
            paidAmount: entry.emiAmount,
            paidDate: monthsAgo(6 - emi),
            paymentMode: emi % 2 === 0 ? PaymentMode.UPI : PaymentMode.NEFT,
            paymentReference: `UTR${loanDoc.accountNumber.replace(/-/g, "")}${emi}`,
          },
          userId
        );
        stats.paymentsRecorded++;
      }
    }

    await markOverdueInstalments(loanDoc._id.toString());
    const overdueCount = await RepaymentEntry.countDocuments({
      loanAccountId: loanDoc._id,
      status: "overdue",
    });
    if (overdueCount > 0) stats.loansWithOverdue++;
  }

  return stats;
}

async function main() {
  const force = process.env.FORCE === "1";

  await connectDatabase();
  await ensurePrerequisites();

  if (!force && (await isAlreadySeeded())) {
    console.log(
      `Demo data already exists (${DEMO_COUNT} seed clients). Set FORCE=1 to seed again (clear DB first).`
    );
    await disconnectDatabase();
    return;
  }

  const userId = await getAdminUserId();

  console.log(`Seeding ${DEMO_COUNT} demo clients...`);
  const clients = await seedClients(userId);
  console.log(`Created ${clients.length} clients.`);

  console.log("Seeding loans (6 draft + 14 active with payments/overdue)...");
  const loanStats = await seedLoans(clients, userId);

  console.log("\nDemo seed complete:");
  console.log(`  Clients:           ${clients.length}`);
  console.log(`  Draft loans:       ${loanStats.draft}`);
  console.log(`  Active loans:      ${loanStats.active}`);
  console.log(`  Payments recorded: ${loanStats.paymentsRecorded}`);
  console.log(`  Loans w/ overdue:  ${loanStats.loansWithOverdue}`);
  console.log("\nLogin: admin@captree.com / admin123");

  await disconnectDatabase();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDatabase();
  process.exit(1);
});
