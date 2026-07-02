import { Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as authService from "../services/authService";
import { AuthenticatedRequest } from "../types";

export const login = asyncHandler(async (req, res: Response) => {
  const { email, password } = req.body as authService.LoginInput;
  const result = await authService.login(email, password);

  res.json({
    success: true,
    data: result,
  });
});

export const me = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const user = await authService.getMe(req.user!.id);

  res.json({
    success: true,
    data: { user },
  });
});
