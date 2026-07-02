import mongoose, { Document, Schema } from "mongoose";

export interface ILoanNote extends Document {
  loanAccountId: mongoose.Types.ObjectId;
  text: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const loanNoteSchema = new Schema<ILoanNote>(
  {
    loanAccountId: {
      type: Schema.Types.ObjectId,
      ref: "LoanAccount",
      required: true,
      index: true,
    },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export const LoanNote = mongoose.model<ILoanNote>("LoanNote", loanNoteSchema);
