import mongoose, { Document, Schema } from "mongoose";

export interface IAuditLog extends Document {
  entityType: string;
  entityId: mongoose.Types.ObjectId;
  action: string;
  performedBy: mongoose.Types.ObjectId;
  performedAt: Date;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

const auditLogSchema = new Schema<IAuditLog>({
  entityType: { type: String, required: true, index: true },
  entityId: { type: Schema.Types.ObjectId, required: true, index: true },
  action: { type: String, required: true },
  performedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  performedAt: { type: Date, default: Date.now, index: true },
  before: { type: Schema.Types.Mixed },
  after: { type: Schema.Types.Mixed },
  metadata: { type: Schema.Types.Mixed },
});

export const AuditLog = mongoose.model<IAuditLog>("AuditLog", auditLogSchema);

export async function createAuditLog(
  entry: Omit<IAuditLog, keyof Document | "performedAt"> & {
    performedAt?: Date;
  }
): Promise<void> {
  await AuditLog.create(entry);
}
