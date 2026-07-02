import { InterestMethod } from "../types/enums";

export interface InstalmentRow {
  instalmentNo: number;
  dueDate: Date;
  emiAmount: number;
  principalComponent: number;
  interestComponent: number;
  outstandingPrincipalAfter: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

export function generateReducingBalanceSchedule(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  firstEmiDate: Date;
}): InstalmentRow[] {
  const { principal, annualRate, tenureMonths, firstEmiDate } = params;
  const monthlyRate = annualRate / 12 / 100;

  let emi: number;
  if (monthlyRate === 0) {
    emi = round2(principal / tenureMonths);
  } else {
    const factor = Math.pow(1 + monthlyRate, tenureMonths);
    emi = round2((principal * monthlyRate * factor) / (factor - 1));
  }

  const schedule: InstalmentRow[] = [];
  let outstanding = principal;

  for (let i = 1; i <= tenureMonths; i++) {
    const interest = round2(outstanding * monthlyRate);
    let principalComponent = round2(emi - interest);

    if (i === tenureMonths) {
      principalComponent = round2(outstanding);
    }

    const emiAmount = round2(principalComponent + interest);
    outstanding = round2(outstanding - principalComponent);

    schedule.push({
      instalmentNo: i,
      dueDate: addMonths(firstEmiDate, i - 1),
      emiAmount,
      principalComponent,
      interestComponent: interest,
      outstandingPrincipalAfter: Math.max(0, outstanding),
    });
  }

  return schedule;
}

export function generateFlatRateSchedule(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  firstEmiDate: Date;
}): InstalmentRow[] {
  const { principal, annualRate, tenureMonths, firstEmiDate } = params;
  const tenureYears = tenureMonths / 12;
  const totalInterest = round2((principal * annualRate * tenureYears) / 100);
  const totalPayable = round2(principal + totalInterest);
  const emi = round2(totalPayable / tenureMonths);
  const principalPerMonth = round2(principal / tenureMonths);
  const interestPerMonth = round2(totalInterest / tenureMonths);

  const schedule: InstalmentRow[] = [];
  let outstanding = principal;

  for (let i = 1; i <= tenureMonths; i++) {
    let principalComponent = principalPerMonth;
    let interestComponent = interestPerMonth;

    if (i === tenureMonths) {
      principalComponent = round2(outstanding);
      interestComponent = round2(emi - principalComponent);
    }

    outstanding = round2(outstanding - principalComponent);

    schedule.push({
      instalmentNo: i,
      dueDate: addMonths(firstEmiDate, i - 1),
      emiAmount: emi,
      principalComponent,
      interestComponent,
      outstandingPrincipalAfter: Math.max(0, outstanding),
    });
  }

  return schedule;
}

export function generateBulletSchedule(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  firstEmiDate: Date;
  method: InterestMethod;
}): InstalmentRow[] {
  const { principal, annualRate, tenureMonths, firstEmiDate, method } = params;
  const monthlyRate = annualRate / 12 / 100;

  let totalInterest: number;
  if (
    method === InterestMethod.FLAT_RATE ||
    method === InterestMethod.SIMPLE_INTEREST
  ) {
    totalInterest = round2((principal * annualRate * (tenureMonths / 12)) / 100);
  } else {
    totalInterest = round2(principal * monthlyRate * tenureMonths);
  }

  const emiAmount = round2(principal + totalInterest);

  return [
    {
      instalmentNo: 1,
      dueDate: firstEmiDate,
      emiAmount,
      principalComponent: round2(principal),
      interestComponent: totalInterest,
      outstandingPrincipalAfter: 0,
    },
  ];
}

export function generateInterestOnlySchedule(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  firstEmiDate: Date;
  method: InterestMethod;
}): InstalmentRow[] {
  const { principal, annualRate, tenureMonths, firstEmiDate, method } = params;
  const monthlyRate = annualRate / 12 / 100;
  const flatMonthlyInterest =
    method === InterestMethod.FLAT_RATE || method === InterestMethod.SIMPLE_INTEREST
      ? round2(
          (principal * annualRate * (tenureMonths / 12)) / 100 / tenureMonths
        )
      : null;

  const schedule: InstalmentRow[] = [];

  for (let i = 1; i <= tenureMonths; i++) {
    const interest =
      flatMonthlyInterest ?? round2(principal * monthlyRate);
    const isLast = i === tenureMonths;
    const principalComponent = isLast ? round2(principal) : 0;
    const emiAmount = round2(principalComponent + interest);

    schedule.push({
      instalmentNo: i,
      dueDate: addMonths(firstEmiDate, i - 1),
      emiAmount,
      principalComponent,
      interestComponent: interest,
      outstandingPrincipalAfter: isLast ? 0 : round2(principal),
    });
  }

  return schedule;
}

export function generateRepaymentSchedule(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  firstEmiDate: Date;
  method: InterestMethod;
  repaymentType: string;
}): InstalmentRow[] {
  if (params.repaymentType === "bullet") {
    return generateBulletSchedule(params);
  }
  if (params.repaymentType === "interest_only") {
    return generateInterestOnlySchedule(params);
  }
  return generateEmiSchedule(params);
}

export function generateEmiSchedule(params: {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  firstEmiDate: Date;
  method: InterestMethod;
}): InstalmentRow[] {
  if (params.method === InterestMethod.FLAT_RATE) {
    return generateFlatRateSchedule(params);
  }
  return generateReducingBalanceSchedule(params);
}

export function scheduleSummary(rows: InstalmentRow[]) {
  const totalPayable = round2(rows.reduce((sum, r) => sum + r.emiAmount, 0));
  const totalInterest = round2(
    rows.reduce((sum, r) => sum + r.interestComponent, 0)
  );
  return { totalPayable, totalInterest, totalInstalments: rows.length };
}
