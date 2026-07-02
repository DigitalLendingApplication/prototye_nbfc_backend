import mongoose, { Document, Schema } from "mongoose";
import { LoanDocumentType } from "../types/enums";

export interface ILoanDocument extends Document {
  loanAccountId: mongoose.Types.ObjectId;
  documentType: LoanDocumentType;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  generatedBy: mongoose.Types.ObjectId;
  generatedAt: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const loanDocumentSchema = new Schema<ILoanDocument>(
  {
    loanAccountId: {
      type: Schema.Types.ObjectId,
      ref: "LoanAccount",
      required: true,
      index: true,
    },
    documentType: {
      type: String,
      enum: Object.values(LoanDocumentType),
      required: true,
    },
    fileName: { type: String, required: true },
    fileUrl: { type: String, required: true },
    mimeType: { type: String, default: "application/pdf" },
    generatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    generatedAt: { type: Date, default: Date.now },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

loanDocumentSchema.index({ loanAccountId: 1, documentType: 1, version: -1 });

export const LoanDocument = mongoose.model<ILoanDocument>(
  "LoanDocument",
  loanDocumentSchema
);
