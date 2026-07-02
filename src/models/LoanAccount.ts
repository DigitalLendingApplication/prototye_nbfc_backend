import mongoose, { Document, Schema } from "mongoose";
import { InterestMethod, LoanStatus } from "../types/enums";

export interface ILoanOverride {
  field: string;
  productDefault: unknown;
  sanctionedValue: unknown;
  overriddenBy: mongoose.Types.ObjectId;
  overriddenAt: Date;
  reason?: string;
}

export interface ILoanAccount extends Document {
  accountNumber: string;
  clientId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productCode: string;
  sanctionedAmount: number;
  interestRate: number;
  interestMethod: InterestMethod;
  tenureMonths: number;
  repaymentFrequency: "monthly";
  sanctionDate?: Date;
  disbursementDate?: Date;
  firstEmiDate?: Date;
  maturityDate?: Date;
  processingFee: number;
  processingFeeGst: number;
  status: LoanStatus;
  outstandingPrincipal: number;
  totalInterestPaid: number;
  totalPrincipalPaid: number;
  totalTdsDeducted: number;
  tdsApplicable: boolean;
  tdsRate: number;
  overrides: ILoanOverride[];
  createdBy: mongoose.Types.ObjectId;
  sanctionedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const loanAccountSchema = new Schema<ILoanAccount>(
  {
    accountNumber: { type: String, required: true, unique: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "LoanProduct",
      required: true,
    },
    productCode: { type: String, required: true, uppercase: true },
    sanctionedAmount: { type: Number, required: true, min: 0 },
    interestRate: { type: Number, required: true, min: 0 },
    interestMethod: {
      type: String,
      enum: Object.values(InterestMethod),
      required: true,
    },
    tenureMonths: { type: Number, required: true, min: 1 },
    repaymentFrequency: {
      type: String,
      enum: ["monthly"],
      default: "monthly",
    },
    sanctionDate: { type: Date },
    disbursementDate: { type: Date },
    firstEmiDate: { type: Date },
    maturityDate: { type: Date },
    processingFee: { type: Number, default: 0 },
    processingFeeGst: { type: Number, default: 0 },
    status: {
      type: String,
      enum: Object.values(LoanStatus),
      default: LoanStatus.DRAFT,
    },
    outstandingPrincipal: { type: Number, default: 0 },
    totalInterestPaid: { type: Number, default: 0 },
    totalPrincipalPaid: { type: Number, default: 0 },
    totalTdsDeducted: { type: Number, default: 0 },
    tdsApplicable: { type: Boolean, default: false },
    tdsRate: { type: Number, default: 0 },
    overrides: [
      {
        field: String,
        productDefault: Schema.Types.Mixed,
        sanctionedValue: Schema.Types.Mixed,
        overriddenBy: { type: Schema.Types.ObjectId, ref: "User" },
        overriddenAt: { type: Date, default: Date.now },
        reason: String,
      },
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sanctionedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

loanAccountSchema.index({ clientId: 1 });
loanAccountSchema.index({ productCode: 1 });
loanAccountSchema.index({ status: 1 });
loanAccountSchema.index({ status: 1, productCode: 1 });
loanAccountSchema.index({ clientId: 1, status: 1 });
loanAccountSchema.index({ createdAt: -1 });
loanAccountSchema.index({ sanctionDate: -1 });
loanAccountSchema.index({ sanctionedAmount: 1 });

export const LoanAccount = mongoose.model<ILoanAccount>(
  "LoanAccount",
  loanAccountSchema
);
