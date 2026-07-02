import { z } from "zod";
import mongoose from "mongoose";
import { LoanProduct, ILoanProduct } from "../models/LoanProduct";
import { AppError } from "../utils/AppError";
import {
  ClientType,
  InterestMethod,
  ProductCategory,
  ProductStatus,
  RepaymentType,
} from "../types/enums";

const chargeSchema = z.object({
  type: z.enum(["flat", "percentage"]),
  value: z.number().min(0),
});

const productFieldsSchema = z.object({
  productCode: z
    .string()
    .min(2)
    .max(10)
    .transform((v) => v.toUpperCase()),
  name: z.string().min(2).max(60),
  category: z
    .enum([ProductCategory.LOAN, ProductCategory.OD, ProductCategory.INVESTMENT])
    .default(ProductCategory.LOAN),
  repaymentType: z.enum([
    RepaymentType.EMI,
    RepaymentType.INTEREST_ONLY,
    RepaymentType.BULLET,
  ]),
  interestMethod: z.enum([
    InterestMethod.REDUCING_BALANCE,
    InterestMethod.FLAT_RATE,
    InterestMethod.SIMPLE_INTEREST,
  ]),
  rateDefault: z.number().min(0.01).max(99.99),
  rateMin: z.number().min(0.01).max(99.99),
  rateMax: z.number().min(0.01).max(99.99),
  tenureMinMonths: z.number().int().min(1),
  tenureMaxMonths: z.number().int().min(1),
  amountMin: z.number().min(1000),
  amountMax: z.number().min(1000),
  processingFee: chargeSchema
    .extend({ gstApplicable: z.boolean() })
    .optional(),
  prepaymentPenalty: chargeSchema.optional(),
  latePaymentCharge: z
    .object({
      type: z.enum(["per_day", "per_month", "flat"]),
      value: z.number().min(0),
    })
    .optional(),
  tdsApplicable: z.boolean().optional(),
  tdsRateOverride: z.number().optional(),
  allowedClientTypes: z
    .array(z.enum([ClientType.INDIVIDUAL, ClientType.BUSINESS]))
    .min(1)
    .optional(),
  status: z
    .enum([ProductStatus.DRAFT, ProductStatus.ACTIVE, ProductStatus.INACTIVE])
    .optional(),
  internalNotes: z.string().optional(),
});

function refineProductBounds(
  data: {
    rateMin?: number;
    rateMax?: number;
    rateDefault?: number;
    tenureMinMonths?: number;
    tenureMaxMonths?: number;
    amountMin?: number;
    amountMax?: number;
  },
  ctx: z.RefinementCtx
) {
  if (
    data.rateMin !== undefined &&
    data.rateMax !== undefined &&
    data.rateMin > data.rateMax
  ) {
    ctx.addIssue({
      code: "custom",
      message: "rateMin cannot exceed rateMax",
      path: ["rateMin"],
    });
  }
  if (
    data.rateDefault !== undefined &&
    data.rateMin !== undefined &&
    data.rateMax !== undefined &&
    (data.rateDefault < data.rateMin || data.rateDefault > data.rateMax)
  ) {
    ctx.addIssue({
      code: "custom",
      message: "rateDefault must be within rateMin and rateMax",
      path: ["rateDefault"],
    });
  }
  if (
    data.tenureMinMonths !== undefined &&
    data.tenureMaxMonths !== undefined &&
    data.tenureMinMonths > data.tenureMaxMonths
  ) {
    ctx.addIssue({
      code: "custom",
      message: "tenureMinMonths cannot exceed tenureMaxMonths",
      path: ["tenureMinMonths"],
    });
  }
  if (
    data.amountMin !== undefined &&
    data.amountMax !== undefined &&
    data.amountMin > data.amountMax
  ) {
    ctx.addIssue({
      code: "custom",
      message: "amountMin cannot exceed amountMax",
      path: ["amountMin"],
    });
  }
}

export const createProductSchema = productFieldsSchema.superRefine((data, ctx) =>
  refineProductBounds(data, ctx)
);

export const updateProductSchema = productFieldsSchema
  .partial()
  .superRefine((data, ctx) => refineProductBounds(data, ctx));

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

function toProductResponse(product: ILoanProduct) {
  const obj = product.toObject();
  return { ...obj, _id: product._id.toString() };
}

export async function listProducts(options?: {
  activeOnly?: boolean;
  status?: ProductStatus;
  search?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (options?.activeOnly) {
    filter.status = ProductStatus.ACTIVE;
  } else if (options?.status) {
    filter.status = options.status;
  }
  if (options?.search?.trim()) {
    const term = options.search.trim();
    filter.$or = [
      { productCode: { $regex: term, $options: "i" } },
      { name: { $regex: term, $options: "i" } },
    ];
  }
  const products = await LoanProduct.find(filter).sort({ productCode: 1 });
  return products.map(toProductResponse);
}

export async function getProductById(id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Product not found", 404);
  }
  const product = await LoanProduct.findById(id);
  if (!product) throw new AppError("Product not found", 404);
  return toProductResponse(product);
}

export async function getProductByCode(code: string) {
  const product = await LoanProduct.findOne({
    productCode: code.toUpperCase(),
    status: ProductStatus.ACTIVE,
  });
  if (!product) throw new AppError("Product not found", 404);
  return product;
}

export async function createProduct(input: CreateProductInput) {
  const existing = await LoanProduct.findOne({ productCode: input.productCode });
  if (existing) {
    throw new AppError("Product code already exists", 409);
  }
  const product = await LoanProduct.create(input);
  return toProductResponse(product);
}

export async function updateProduct(id: string, input: UpdateProductInput) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Product not found", 404);
  }
  const product = await LoanProduct.findById(id);
  if (!product) throw new AppError("Product not found", 404);

  Object.assign(product, input);
  await product.save();
  return toProductResponse(product);
}

export const SEED_PRODUCTS: CreateProductInput[] = [
  {
    productCode: "PL",
    name: "Personal Loan",
    category: ProductCategory.LOAN,
    repaymentType: RepaymentType.EMI,
    interestMethod: InterestMethod.REDUCING_BALANCE,
    rateDefault: 12,
    rateMin: 8,
    rateMax: 24,
    tenureMinMonths: 12,
    tenureMaxMonths: 360,
    amountMin: 10_000,
    amountMax: 50_00_000,
    processingFee: { type: "percentage", value: 1, gstApplicable: true },
    prepaymentPenalty: { type: "percentage", value: 2 },
    latePaymentCharge: { type: "per_month", value: 500 },
    tdsApplicable: false,
    allowedClientTypes: [ClientType.INDIVIDUAL],
    status: ProductStatus.ACTIVE,
    internalNotes: "Personal Loan — EMI (Principal + Interest), reducing balance. Amount: ₹10,000 – ₹50,00,000.",
  },
  {
    productCode: "BL",
    name: "Business Loan",
    category: ProductCategory.LOAN,
    repaymentType: RepaymentType.EMI,
    interestMethod: InterestMethod.REDUCING_BALANCE,
    rateDefault: 14,
    rateMin: 10,
    rateMax: 22,
    tenureMinMonths: 12,
    tenureMaxMonths: 360,
    amountMin: 10_000,
    amountMax: 50_00_000,
    processingFee: { type: "percentage", value: 1.5, gstApplicable: true },
    prepaymentPenalty: { type: "percentage", value: 2 },
    latePaymentCharge: { type: "per_month", value: 500 },
    tdsApplicable: true,
    tdsRateOverride: 10,
    allowedClientTypes: [ClientType.BUSINESS],
    status: ProductStatus.ACTIVE,
    internalNotes: "Business Loan — EMI with 10% TDS on interest (Sec. 194A). Requires business client.",
  },
];

export async function seedProducts() {
  const results = [];
  for (const data of SEED_PRODUCTS) {
    const existing = await LoanProduct.findOne({ productCode: data.productCode });
    if (existing) {
      if (data.productCode === "BL") {
        existing.tdsApplicable = true;
        existing.tdsRateOverride = 10;
        existing.allowedClientTypes = [ClientType.BUSINESS];
        existing.internalNotes = data.internalNotes;
        await existing.save();
      } else if (data.productCode === "PL") {
        existing.allowedClientTypes = [ClientType.INDIVIDUAL];
        await existing.save();
      }
      results.push({ productCode: data.productCode, created: false, updated: data.productCode === "BL" || data.productCode === "PL" });
    } else {
      await LoanProduct.create(data);
      results.push({ productCode: data.productCode, created: true, updated: false });
    }
  }
  return results;
}
