import { Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AuthenticatedRequest } from "../types";
import { getDashboardSummary } from "../services/dashboardService";

export const getSummary = asyncHandler(
  async (_req: AuthenticatedRequest, res: Response) => {
    const summary = await getDashboardSummary();
    res.json({ success: true, data: { summary } });
  }
);
