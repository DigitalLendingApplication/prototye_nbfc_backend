import mongoose, { Document, Schema } from "mongoose";
import { KycDocumentType } from "../types/enums";

export interface IClientDocument extends Document {
  clientId: mongoose.Types.ObjectId;
  documentType: KycDocumentType;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
}

const clientDocumentSchema = new Schema<IClientDocument>({
  clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true, index: true },
  documentType: {
    type: String,
    enum: Object.values(KycDocumentType),
    required: true,
  },
  fileName: { type: String, required: true },
  fileUrl: { type: String, required: true },
  mimeType: { type: String, required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  uploadedAt: { type: Date, default: Date.now },
});

clientDocumentSchema.index({ clientId: 1, documentType: 1 });

export const ClientDocument = mongoose.model<IClientDocument>(
  "ClientDocument",
  clientDocumentSchema
);
