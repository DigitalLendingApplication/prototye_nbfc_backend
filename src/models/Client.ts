import mongoose, { Document, Schema } from "mongoose";
import {
  BankAccountType,
  ClientType,
  IncomeSlab,
} from "../types/enums";

export interface IClient extends Document {
  clientCode: string;
  fullName: string;
  dateOfBirth: Date;
  pan: string;
  aadhaar: string;
  clientType: ClientType;
  businessName?: string;
  gstin?: string;
  mobile: string;
  alternateMobile?: string;
  email?: string;
  address: {
    current: string;
    permanent: string;
  };
  incomeSlab: IncomeSlab;
  tdsExemptionSubmitted: boolean;
  bankDetails: {
    accountNumber: string;
    ifsc: string;
    accountType: BankAccountType;
  };
  onboardingDate: Date;
  cibilScore?: number;
  dematAccountNo?: string;
  isActive: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const clientSchema = new Schema<IClient>(
  {
    clientCode: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, trim: true },
    dateOfBirth: { type: Date, required: true },
    pan: { type: String, required: true, unique: true, uppercase: true, trim: true },
    aadhaar: { type: String, required: true, trim: true },
    clientType: {
      type: String,
      enum: Object.values(ClientType),
      required: true,
    },
    businessName: { type: String, trim: true },
    gstin: { type: String, trim: true, uppercase: true },
    mobile: { type: String, required: true, trim: true },
    alternateMobile: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    address: {
      current: { type: String, required: true },
      permanent: { type: String, required: true },
    },
    incomeSlab: {
      type: String,
      enum: Object.values(IncomeSlab),
      required: true,
    },
    tdsExemptionSubmitted: { type: Boolean, default: false },
    bankDetails: {
      accountNumber: { type: String, required: true },
      ifsc: { type: String, required: true, uppercase: true },
      accountType: {
        type: String,
        enum: Object.values(BankAccountType),
        required: true,
      },
    },
    onboardingDate: { type: Date, required: true },
    cibilScore: { type: Number, min: 300, max: 900 },
    dematAccountNo: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

clientSchema.index({ fullName: "text", mobile: "text", pan: "text" });
clientSchema.index({ mobile: 1 });

export const Client = mongoose.model<IClient>("Client", clientSchema);
