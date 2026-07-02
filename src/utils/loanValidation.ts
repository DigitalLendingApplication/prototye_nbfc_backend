import { ILoanProduct } from "../models/LoanProduct";
import { AppError } from "./AppError";

export function validateLoanTerms(
  product: ILoanProduct,
  terms: {
    sanctionedAmount: number;
    interestRate: number;
    tenureMonths: number;
  }
): void {
  if (terms.sanctionedAmount < product.amountMin) {
    throw new AppError(
      `Amount must be at least ₹${product.amountMin.toLocaleString("en-IN")}`,
      400
    );
  }
  if (terms.sanctionedAmount > product.amountMax) {
    throw new AppError(
      `Amount cannot exceed ₹${product.amountMax.toLocaleString("en-IN")}`,
      400
    );
  }
  if (terms.interestRate < product.rateMin || terms.interestRate > product.rateMax) {
    throw new AppError(
      `Interest rate must be between ${product.rateMin}% and ${product.rateMax}%`,
      400
    );
  }
  if (
    terms.tenureMonths < product.tenureMinMonths ||
    terms.tenureMonths > product.tenureMaxMonths
  ) {
    throw new AppError(
      `Tenure must be between ${product.tenureMinMonths} and ${product.tenureMaxMonths} months`,
      400
    );
  }
}
