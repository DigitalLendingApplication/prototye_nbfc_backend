import { Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AuthenticatedRequest } from "../types";
import { paramId } from "../utils/params";
import * as loanProductService from "../services/loanProductService";

export const listProducts = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const activeOnly = req.query.active === "true";
    const status = req.query.status as
      | "draft"
      | "active"
      | "inactive"
      | undefined;
    const search = req.query.search as string | undefined;
    const products = await loanProductService.listProducts({
      activeOnly,
      status,
      search,
    });
    res.json({ success: true, data: { products } });
  }
);

export const getProduct = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const product = await loanProductService.getProductById(
      paramId(req.params.id)
    );
    res.json({ success: true, data: { product } });
  }
);

export const createProduct = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const product = await loanProductService.createProduct(req.body);
    res.status(201).json({ success: true, data: { product } });
  }
);

export const updateProduct = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const product = await loanProductService.updateProduct(
      paramId(req.params.id),
      req.body
    );
    res.json({ success: true, data: { product } });
  }
);
