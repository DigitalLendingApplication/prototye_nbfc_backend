import { LoanAccount } from "../models/LoanAccount";

export async function generateAccountNumber(productCode: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `${productCode.toUpperCase()}-${year}-`;

  const last = await LoanAccount.findOne({
    accountNumber: { $regex: `^${prefix}` },
  })
    .sort({ accountNumber: -1 })
    .select("accountNumber")
    .lean();

  let next = 1;
  if (last?.accountNumber) {
    const match = last.accountNumber.match(/-(\d+)$/);
    if (match) next = parseInt(match[1], 10) + 1;
  }

  return `${prefix}${String(next).padStart(5, "0")}`;
}
