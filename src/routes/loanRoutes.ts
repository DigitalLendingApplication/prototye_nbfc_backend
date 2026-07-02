import { Router } from "express";
import {
  addLoanNote,
  createLoan,
  getForeclosure,
  getLoan,
  getLoanAudit,
  getLoanNotes,
  getPayments,
  getRepaymentSummary,
  getSchedule,
  listLoanDocuments,
  listLoans,
  overrideLoan,
  recordPayment,
  regenerateLoanDocuments,
  sanctionLoan,
  updateLoan,
  writeOffLoan,
} from "../controllers/loanController";
import { authenticate, authorize } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { UserRole } from "../types/enums";
import {
  createLoanSchema,
  overrideLoanSchema,
  updateLoanSchema,
} from "../services/loanService";
import { recordPaymentSchema } from "../services/paymentService";

const router = Router();

router.use(authenticate);

router.post("/", validateBody(createLoanSchema), createLoan);
router.get("/", listLoans);
router.get("/:id/repayment-summary", getRepaymentSummary);
router.get("/:id/foreclosure", getForeclosure);
router.post("/:id/write-off", authorize(UserRole.ADMIN, UserRole.MANAGER), writeOffLoan);
router.get("/:id/notes", getLoanNotes);
router.post("/:id/notes", addLoanNote);
router.get("/:id/audit", getLoanAudit);
router.get("/:id/schedule", getSchedule);
router.get("/:id/payments", getPayments);
router.get("/:id/documents", listLoanDocuments);
router.post("/:id/documents/generate", regenerateLoanDocuments);
router.post(
  "/:id/instalments/:instalmentNo/pay",
  validateBody(recordPaymentSchema),
  recordPayment
);
router.get("/:id", getLoan);
router.put("/:id", validateBody(updateLoanSchema), updateLoan);
router.post(
  "/:id/override",
  authorize(UserRole.ADMIN, UserRole.MANAGER),
  validateBody(overrideLoanSchema),
  overrideLoan
);
router.post("/:id/sanction", sanctionLoan);

export default router;
