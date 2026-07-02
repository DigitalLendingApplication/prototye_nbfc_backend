import { Router } from "express";
import {
  createProduct,
  getProduct,
  listProducts,
  updateProduct,
} from "../controllers/loanProductController";
import { authenticate, authorize } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { UserRole } from "../types/enums";
import {
  createProductSchema,
  updateProductSchema,
} from "../services/loanProductService";

const router = Router();

router.use(authenticate);

router.get("/", listProducts);
router.get("/:id", getProduct);
router.post(
  "/",
  authorize(UserRole.ADMIN),
  validateBody(createProductSchema),
  createProduct
);
router.put(
  "/:id",
  authorize(UserRole.ADMIN),
  validateBody(updateProductSchema),
  updateProduct
);

export default router;
