import { IChargeConfig, ILatePaymentCharge } from "../models/LoanProduct";

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateProcessingFee(
  sanctionedAmount: number,
  config: IChargeConfig
): number {
  if (config.type === "percentage") {
    return round2((sanctionedAmount * config.value) / 100);
  }
  return round2(config.value);
}

export function calculateProcessingFeeGst(
  processingFee: number,
  gstApplicable: boolean,
  gstRate = 18
): number {
  if (!gstApplicable || processingFee <= 0) return 0;
  return round2((processingFee * gstRate) / 100);
}

export function calculateLateFee(
  config: ILatePaymentCharge,
  dueDate: Date,
  asOf: Date = new Date()
): number {
  if (config.value <= 0) return 0;

  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const today = new Date(asOf);
  today.setHours(0, 0, 0, 0);

  if (today <= due) return 0;

  if (config.type === "flat") {
    return round2(config.value);
  }

  if (config.type === "per_month") {
    const monthsOverdue = Math.max(
      1,
      (today.getFullYear() - due.getFullYear()) * 12 +
        (today.getMonth() - due.getMonth())
    );
    return round2(config.value * monthsOverdue);
  }

  // per_day
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysOverdue = Math.max(1, Math.floor((today.getTime() - due.getTime()) / msPerDay));
  return round2(config.value * daysOverdue);
}
