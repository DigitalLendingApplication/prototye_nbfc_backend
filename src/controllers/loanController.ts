import { Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { AuthenticatedRequest } from "../types";
import { paramId } from "../utils/params";
import { LoanStatus } from "../types/enums";
import * as loanService from "../services/loanService";
import * as paymentService from "../services/paymentService";
import * as loanDocumentService from "../services/loanDocumentService";
import * as repaymentSummaryService from "../services/repaymentSummaryService";
import { recordPaymentSchema } from "../services/paymentService";

export const createLoan = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const loan = await loanService.createLoan(req.body, req.user!.id);
    res.status(201).json({ success: true, data: { loan } });
  }
);

export const listLoans = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const status = req.query.status as LoanStatus | "overdue" | undefined;
    const productCode = req.query.productCode as string | undefined;
    const clientId = req.query.clientId as string | undefined;
    const search = req.query.search as string | undefined;
    const sanctionDateFrom = req.query.sanctionDateFrom
      ? new Date(String(req.query.sanctionDateFrom))
      : undefined;
    const sanctionDateTo = req.query.sanctionDateTo
      ? new Date(String(req.query.sanctionDateTo))
      : undefined;
    const createdFrom = req.query.createdFrom
      ? new Date(String(req.query.createdFrom))
      : undefined;
    const createdTo = req.query.createdTo
      ? new Date(String(req.query.createdTo))
      : undefined;
    const amountMin = req.query.amountMin
      ? Number(req.query.amountMin)
      : undefined;
    const amountMax = req.query.amountMax
      ? Number(req.query.amountMax)
      : undefined;
    const sortBy = req.query.sortBy as
      | "createdAt"
      | "sanctionDate"
      | "sanctionedAmount"
      | "accountNumber"
      | undefined;
    const sortOrder = req.query.sortOrder as "asc" | "desc" | undefined;

    const result = await loanService.listLoans({
      page,
      limit,
      status,
      productCode,
      clientId,
      search,
      sanctionDateFrom,
      sanctionDateTo,
      createdFrom,
      createdTo,
      amountMin,
      amountMax,
      sortBy,
      sortOrder,
    });
    res.json({ success: true, data: result });
  }
);

export const getLoan = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const loan = await loanService.getLoanById(paramId(req.params.id));
    res.json({ success: true, data: { loan } });
  }
);

export const updateLoan = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const loan = await loanService.updateLoan(
      paramId(req.params.id),
      req.body,
      req.user!.id
    );
    res.json({ success: true, data: { loan } });
  }
);

export const overrideLoan = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const loan = await loanService.overrideLoan(
      paramId(req.params.id),
      req.body,
      req.user!.id,
      req.user!.role
    );
    res.json({ success: true, data: { loan } });
  }
);

export const sanctionLoan = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const loan = await loanService.sanctionLoan(
      paramId(req.params.id),
      req.user!.id
    );
    res.json({ success: true, data: { loan } });
  }
);

export const getSchedule = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const schedule = await loanService.getLoanSchedule(paramId(req.params.id), {
      page,
      limit,
    });
    res.json({ success: true, data: schedule });
  }
);

export const recordPayment = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const instalmentNo = Number(req.params.instalmentNo);
    if (!Number.isInteger(instalmentNo) || instalmentNo < 1) {
      res.status(400).json({ success: false, message: "Invalid instalment number" });
      return;
    }
    const result = await paymentService.recordInstalmentPayment(
      paramId(req.params.id),
      instalmentNo,
      req.body,
      req.user!.id
    );
    res.json({ success: true, data: result });
  }
);

export const getPayments = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const payments = await paymentService.getLoanPayments(paramId(req.params.id));
    res.json({ success: true, data: { payments } });
  }
);

export const listLoanDocuments = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const documents = await loanDocumentService.listLoanDocuments(
      paramId(req.params.id)
    );
    res.json({ success: true, data: { documents } });
  }
);

export const regenerateLoanDocuments = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const documents = await loanDocumentService.generateAllLoanDocuments(
      paramId(req.params.id),
      req.user!.id
    );
    res.json({ success: true, data: { documents } });
  }
);

export const getRepaymentSummary = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const summary = await repaymentSummaryService.getRepaymentSummary(paramId(req.params.id));
    res.json({ success: true, data: { summary } });
  }
);

export const getForeclosure = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const preview = await repaymentSummaryService.getForeclosurePreview(paramId(req.params.id));
    res.json({ success: true, data: { preview } });
  }
);

const writeOffSchema = z.object({ reason: z.string().min(5) });

export const writeOffLoan = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const { reason } = writeOffSchema.parse(req.body);
    const result = await repaymentSummaryService.writeOffLoan(
      paramId(req.params.id),
      req.user!.id,
      req.user!.role,
      reason
    );
    res.json({ success: true, data: result });
  }
);

export const getLoanNotes = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const notes = await repaymentSummaryService.getLoanNotes(paramId(req.params.id));
    res.json({ success: true, data: { notes } });
  }
);

const addNoteSchema = z.object({ text: z.string().min(1).max(2000) });

export const addLoanNote = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const { text } = addNoteSchema.parse(req.body);
    const note = await repaymentSummaryService.addLoanNote(
      paramId(req.params.id),
      req.user!.id,
      text
    );
    res.status(201).json({ success: true, data: { note } });
  }
);

export const getLoanAudit = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const entries = await repaymentSummaryService.getLoanAuditTrail(paramId(req.params.id));
    res.json({ success: true, data: { entries } });
  }
);
