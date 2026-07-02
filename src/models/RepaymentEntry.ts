import mongoose, { Document, Schema } from "mongoose";
import { InstalmentStatus } from "../types/enums";

export interface IRepaymentEntry extends Document {
  scheduleId: mongoose.Types.ObjectId;
  loanAccountId: mongoose.Types.ObjectId;
  clientId: mongoose.Types.ObjectId;
  instalmentNo: number;
  dueDate: Date;
  emiAmount: number;
  principalComponent: number;
  interestComponent: number;
  outstandingPrincipalAfter: number;
  status: InstalmentStatus;
  paidAmount?: number;
  paidDate?: Date;
  paymentMode?: string;
  paymentReference?: string;
  recordedBy?: mongoose.Types.ObjectId;
  recordedAt?: Date;
  tdsAmount?: number;
  tdsRate?: number;
  lateFeeAmount?: number;
  createdAt: Date;
  updatedAt: Date;
}

const repaymentEntrySchema = new Schema<IRepaymentEntry>(
  {
    scheduleId: {
      type: Schema.Types.ObjectId,
      ref: "RepaymentSchedule",
      required: true,
    },
    loanAccountId: {
      type: Schema.Types.ObjectId,
      ref: "LoanAccount",
      required: true,
      index: true,
    },
    clientId: {
      type: Schema.Types.ObjectId,
      ref: "Client",
      required: true,
      index: true,
    },
    instalmentNo: { type: Number, required: true },
    dueDate: { type: Date, required: true, index: true },
    emiAmount: { type: Number, required: true },
    principalComponent: { type: Number, required: true },
    interestComponent: { type: Number, required: true },
    outstandingPrincipalAfter: { type: Number, required: true },
    status: {
      type: String,
      enum: Object.values(InstalmentStatus),
      default: InstalmentStatus.PENDING,
    },
    paidAmount: { type: Number },
    paidDate: { type: Date },
    paymentMode: { type: String },
    paymentReference: { type: String },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User" },
    recordedAt: { type: Date },
    tdsAmount: { type: Number, default: 0 },
    tdsRate: { type: Number },
    lateFeeAmount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

repaymentEntrySchema.index({ loanAccountId: 1, instalmentNo: 1 }, { unique: true });
repaymentEntrySchema.index({ loanAccountId: 1, status: 1 });

export const RepaymentEntry = mongoose.model<IRepaymentEntry>(
  "RepaymentEntry",
  repaymentEntrySchema
);
