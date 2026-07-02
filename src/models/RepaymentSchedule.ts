import mongoose, { Document, Schema } from "mongoose";

export interface IRepaymentSchedule extends Document {
  loanAccountId: mongoose.Types.ObjectId;
  version: number;
  generatedAt: Date;
  generatedBy: mongoose.Types.ObjectId;
  totalInstalments: number;
  totalPayable: number;
  totalInterest: number;
  isActive: boolean;
}

const repaymentScheduleSchema = new Schema<IRepaymentSchedule>({
  loanAccountId: {
    type: Schema.Types.ObjectId,
    ref: "LoanAccount",
    required: true,
    index: true,
  },
  version: { type: Number, required: true, default: 1 },
  generatedAt: { type: Date, default: Date.now },
  generatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  totalInstalments: { type: Number, required: true },
  totalPayable: { type: Number, required: true },
  totalInterest: { type: Number, required: true },
  isActive: { type: Boolean, default: true },
});

repaymentScheduleSchema.index({ loanAccountId: 1, isActive: 1 });

export const RepaymentSchedule = mongoose.model<IRepaymentSchedule>(
  "RepaymentSchedule",
  repaymentScheduleSchema
);
