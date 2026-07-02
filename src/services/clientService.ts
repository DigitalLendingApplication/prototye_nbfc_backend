import { z } from "zod";
import mongoose from "mongoose";
import { Client, IClient } from "../models/Client";
import { ClientDocument } from "../models/ClientDocument";
import { createAuditLog } from "../models/AuditLog";
import { AppError } from "../utils/AppError";
import { maskAadhaar } from "../utils/aadhaar";
import { generateClientCode } from "../utils/clientCode";
import { isValidPan, normalizePan } from "../utils/pan";
import {
  BankAccountType,
  ClientType,
  IncomeSlab,
  KycDocumentType,
} from "../types/enums";
import { PaginatedResponse } from "../types";

const addressSchema = z.object({
  current: z.string().min(1),
  permanent: z.string().min(1),
});

const bankDetailsSchema = z.object({
  accountNumber: z.string().min(1),
  ifsc: z
    .string()
    .min(11)
    .max(11)
    .transform((v) => v.toUpperCase()),
  accountType: z.enum([
    BankAccountType.SAVINGS,
    BankAccountType.CURRENT,
    BankAccountType.OD,
  ]),
});

const clientFieldsSchema = z.object({
  fullName: z.string().min(2),
  dateOfBirth: z.coerce.date(),
  pan: z.string().transform(normalizePan),
  aadhaar: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().length(12, "Aadhaar must be 12 digits")),
  clientType: z.enum([ClientType.INDIVIDUAL, ClientType.BUSINESS]),
  businessName: z.string().optional(),
  gstin: z.string().optional(),
  mobile: z.string().min(10).max(15),
  alternateMobile: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  address: addressSchema,
  incomeSlab: z.enum([
    IncomeSlab.BELOW_2_5L,
    IncomeSlab.FROM_2_5L_TO_5L,
    IncomeSlab.FROM_5L_TO_10L,
    IncomeSlab.ABOVE_10L,
  ]),
  tdsExemptionSubmitted: z.boolean().default(false),
  bankDetails: bankDetailsSchema,
  onboardingDate: z.coerce.date(),
  cibilScore: z.coerce.number().min(300).max(900).optional(),
  dematAccountNo: z.string().optional(),
});

function refineClientData(
  data: {
    pan?: string;
    clientType?: ClientType;
    businessName?: string;
  },
  ctx: z.RefinementCtx,
  requireBusinessName: boolean
) {
  if (data.pan && !isValidPan(data.pan)) {
    ctx.addIssue({ code: "custom", message: "Invalid PAN format", path: ["pan"] });
  }
  if (
    requireBusinessName &&
    data.clientType === ClientType.BUSINESS &&
    !data.businessName?.trim()
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Business name is required for business clients",
      path: ["businessName"],
    });
  }
  if (
    !requireBusinessName &&
    data.clientType === ClientType.BUSINESS &&
    data.businessName !== undefined &&
    !data.businessName?.trim()
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Business name is required for business clients",
      path: ["businessName"],
    });
  }
}

export const createClientSchema = clientFieldsSchema.superRefine((data, ctx) =>
  refineClientData(data, ctx, true)
);

export const updateClientSchema = clientFieldsSchema
  .partial()
  .superRefine((data, ctx) => refineClientData(data, ctx, false));

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;

export type ClientResponse = Omit<IClient, keyof mongoose.Document | "aadhaar"> & {
  _id: string;
  aadhaarMasked: string;
};

function toClientResponse(client: IClient): ClientResponse {
  const obj = client.toObject();
  const { aadhaar, ...rest } = obj;
  return {
    ...rest,
    _id: client._id.toString(),
    createdBy: client.createdBy.toString(),
    aadhaarMasked: maskAadhaar(aadhaar),
  } as ClientResponse;
}

export async function createClient(
  input: CreateClientInput,
  userId: string
): Promise<ClientResponse> {
  const clientCode = await generateClientCode();

  const client = await Client.create({
    ...input,
    clientCode,
    email: input.email || undefined,
    createdBy: userId,
  });

  await createAuditLog({
    entityType: "client",
    entityId: client._id,
    action: "created",
    performedBy: new mongoose.Types.ObjectId(userId),
    after: { clientCode: client.clientCode, fullName: client.fullName },
  });

  return toClientResponse(client);
}

export async function listClients(params: {
  page?: number;
  limit?: number;
  search?: string;
}): Promise<PaginatedResponse<ClientResponse>> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 50));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = { isActive: true };

  if (params.search?.trim()) {
    const term = params.search.trim();
    filter.$or = [
      { fullName: { $regex: term, $options: "i" } },
      { pan: { $regex: term, $options: "i" } },
      { mobile: { $regex: term, $options: "i" } },
      { clientCode: { $regex: term, $options: "i" } },
    ];
  }

  const [items, total] = await Promise.all([
    Client.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Client.countDocuments(filter),
  ]);

  return {
    items: items.map(toClientResponse),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getClientById(id: string): Promise<ClientResponse> {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Client not found", 404);
  }

  const client = await Client.findById(id);
  if (!client || !client.isActive) {
    throw new AppError("Client not found", 404);
  }

  return toClientResponse(client);
}

export async function updateClient(
  id: string,
  input: UpdateClientInput,
  userId: string
): Promise<ClientResponse> {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Client not found", 404);
  }

  const existing = await Client.findById(id);
  if (!existing || !existing.isActive) {
    throw new AppError("Client not found", 404);
  }

  if (input.pan && !isValidPan(input.pan)) {
    throw new AppError("Invalid PAN format", 400);
  }

  const before = existing.toObject();
  const updates = { ...input };
  if (!updates.aadhaar) {
    delete updates.aadhaar;
  }
  if (updates.email === "") {
    updates.email = undefined;
  }

  Object.assign(existing, updates);
  await existing.save();

  await createAuditLog({
    entityType: "client",
    entityId: existing._id,
    action: "updated",
    performedBy: new mongoose.Types.ObjectId(userId),
    before: { fullName: before.fullName, pan: before.pan },
    after: { fullName: existing.fullName, pan: existing.pan },
  });

  return toClientResponse(existing);
}

export async function listClientDocuments(clientId: string) {
  if (!mongoose.Types.ObjectId.isValid(clientId)) {
    throw new AppError("Client not found", 404);
  }

  const docs = await ClientDocument.find({ clientId }).sort({ uploadedAt: -1 });

  return docs.map((doc) => ({
    _id: doc._id.toString(),
    clientId: doc.clientId.toString(),
    documentType: doc.documentType,
    fileName: doc.fileName,
    fileUrl: doc.fileUrl,
    mimeType: doc.mimeType,
    uploadedAt: doc.uploadedAt,
  }));
}

export async function addClientDocument(
  clientId: string,
  data: {
    documentType: KycDocumentType;
    fileName: string;
    fileUrl: string;
    mimeType: string;
  },
  userId: string
) {
  if (!mongoose.Types.ObjectId.isValid(clientId)) {
    throw new AppError("Client not found", 404);
  }

  const client = await Client.findById(clientId);
  if (!client || !client.isActive) {
    throw new AppError("Client not found", 404);
  }

  const doc = await ClientDocument.create({
    clientId,
    ...data,
    uploadedBy: userId,
  });

  await createAuditLog({
    entityType: "client",
    entityId: client._id,
    action: "document_uploaded",
    performedBy: new mongoose.Types.ObjectId(userId),
    metadata: { documentType: data.documentType, fileName: data.fileName },
  });

  return {
    _id: doc._id.toString(),
    clientId: doc.clientId.toString(),
    documentType: doc.documentType,
    fileName: doc.fileName,
    fileUrl: doc.fileUrl,
    mimeType: doc.mimeType,
    uploadedAt: doc.uploadedAt,
  };
}

export const uploadDocumentSchema = z.object({
  documentType: z.enum([
    KycDocumentType.PHOTO,
    KycDocumentType.AADHAAR_FRONT,
    KycDocumentType.AADHAAR_BACK,
    KycDocumentType.PAN,
    KycDocumentType.CIBIL,
    KycDocumentType.OTHER,
  ]),
});
