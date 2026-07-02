import mongoose, { Document, Schema } from "mongoose";
import {
  ClientType,
  InterestMethod,
  ProductCategory,
  ProductStatus,
  RepaymentType,
} from "../types/enums";

export interface IChargeConfig {
  type: "flat" | "percentage";
  value: number;
}

export interface ILatePaymentCharge {
  type: "per_day" | "per_month" | "flat";
  value: number;
}

export interface ILoanProduct extends Document {
  productCode: string;
  name: string;
  category: ProductCategory;
  repaymentType: RepaymentType;
  interestMethod: InterestMethod;
  rateDefault: number;
  rateMin: number;
  rateMax: number;
  tenureMinMonths: number;
  tenureMaxMonths: number;
  amountMin: number;
  amountMax: number;
  processingFee: IChargeConfig & { gstApplicable: boolean };
  prepaymentPenalty: IChargeConfig;
  latePaymentCharge: ILatePaymentCharge;
  tdsApplicable: boolean;
  tdsRateOverride?: number;
  allowedClientTypes: ClientType[];
  status: ProductStatus;
  internalNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const chargeConfigSchema = new Schema(
  {
    type: { type: String, enum: ["flat", "percentage"], required: true },
    value: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const loanProductSchema = new Schema<ILoanProduct>(
  {
    productCode: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: Object.values(ProductCategory),
      default: ProductCategory.LOAN,
    },
    repaymentType: {
      type: String,
      enum: Object.values(RepaymentType),
      required: true,
    },
    interestMethod: {
      type: String,
      enum: Object.values(InterestMethod),
      required: true,
    },
    rateDefault: { type: Number, required: true },
    rateMin: { type: Number, required: true },
    rateMax: { type: Number, required: true },
    tenureMinMonths: { type: Number, required: true },
    tenureMaxMonths: { type: Number, required: true },
    amountMin: { type: Number, required: true },
    amountMax: { type: Number, required: true },
    processingFee: {
      type: { type: String, enum: ["flat", "percentage"], default: "flat" },
      value: { type: Number, default: 0 },
      gstApplicable: { type: Boolean, default: false },
    },
    prepaymentPenalty: {
      type: chargeConfigSchema,
      default: () => ({ type: "percentage", value: 0 }),
    },
    latePaymentCharge: {
      type: { type: String, enum: ["per_day", "per_month", "flat"], default: "flat" },
      value: { type: Number, default: 0 },
    },
    tdsApplicable: { type: Boolean, default: false },
    tdsRateOverride: { type: Number },
    allowedClientTypes: {
      type: [String],
      enum: Object.values(ClientType),
      default: [ClientType.INDIVIDUAL, ClientType.BUSINESS],
    },
    status: {
      type: String,
      enum: Object.values(ProductStatus),
      default: ProductStatus.ACTIVE,
    },
    internalNotes: { type: String },
  },
  { timestamps: true }
);

loanProductSchema.index({ status: 1 });

export const LoanProduct = mongoose.model<ILoanProduct>(
  "LoanProduct",
  loanProductSchema
);
