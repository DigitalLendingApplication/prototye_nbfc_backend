import { Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AuthenticatedRequest } from "../types";
import { AppError } from "../utils/AppError";
import { getPublicFileUrl } from "../middleware/upload";
import * as clientService from "../services/clientService";

import { paramId } from "../utils/params";

export const createClient = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const client = await clientService.createClient(req.body, req.user!.id);
    res.status(201).json({ success: true, data: { client } });
  }
);

export const listClients = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const search = req.query.search as string | undefined;

    const result = await clientService.listClients({ page, limit, search });
    res.json({ success: true, data: result });
  }
);

export const getClient = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const client = await clientService.getClientById(paramId(req.params.id));
    res.json({ success: true, data: { client } });
  }
);

export const updateClient = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const client = await clientService.updateClient(
      paramId(req.params.id),
      req.body,
      req.user!.id
    );
    res.json({ success: true, data: { client } });
  }
);

export const listDocuments = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const documents = await clientService.listClientDocuments(
      paramId(req.params.id)
    );
    res.json({ success: true, data: { documents } });
  }
);

export const uploadDocument = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.file) {
      throw new AppError("File is required", 400);
    }

    const { documentType } = clientService.uploadDocumentSchema.parse(req.body);

    const document = await clientService.addClientDocument(
      paramId(req.params.id),
      {
        documentType,
        fileName: req.file.originalname,
        fileUrl: getPublicFileUrl(req.file.filename),
        mimeType: req.file.mimetype,
      },
      req.user!.id
    );

    res.status(201).json({ success: true, data: { document } });
  }
);
