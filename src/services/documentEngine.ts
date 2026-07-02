import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { UPLOAD_DIR } from "../middleware/upload";

type PdfDoc = InstanceType<typeof PDFDocument>;

export interface LoanDocumentContext {
  accountNumber: string;
  productName: string;
  productCode: string;
  clientName: string;
  clientCode: string;
  clientType: string;
  businessName?: string;
  pan: string;
  mobile: string;
  address: string;
  sanctionedAmount: number;
  interestRate: number;
  interestMethod: string;
  tenureMonths: number;
  firstEmiDate: string;
  maturityDate: string;
  emiAmount: number;
  totalPayable: number;
  totalInterest: number;
  processingFee: number;
  processingFeeGst: number;
  sanctionDate: string;
  tdsApplicable: boolean;
  tdsRate: number;
  prepaymentPenalty: string;
  latePaymentCharge: string;
}

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(d: string): string {
  return new Date(d).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function ensureLoanUploadDir(loanId: string): string {
  const dir = path.join(UPLOAD_DIR, "loans", loanId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function writePdf(
  filePath: string,
  build: (doc: PdfDoc) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4" });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    build(doc);
    doc.end();
    stream.on("finish", () => resolve());
    stream.on("error", reject);
  });
}

function drawHeader(doc: PdfDoc, title: string) {
  doc.fontSize(18).font("Helvetica-Bold").text("CAPTREE FINANCE", { align: "center" });
  doc.fontSize(9).font("Helvetica").text("NBFC — Loan Management System", { align: "center" });
  doc.moveDown(0.5);
  doc.fontSize(14).font("Helvetica-Bold").text(title, { align: "center" });
  doc.moveDown(1);
  doc.fontSize(10).font("Helvetica");
}

function drawFooter(doc: PdfDoc) {
  const bottom = doc.page.height - 50;
  doc.fontSize(8).font("Helvetica").text(
    "This is a system-generated document. For queries contact your relationship manager.",
    50,
    bottom,
    { align: "center", width: doc.page.width - 100 }
  );
}

export async function generateSanctionLetterPdf(
  ctx: LoanDocumentContext,
  loanId: string
): Promise<{ filePath: string; fileName: string }> {
  const dir = ensureLoanUploadDir(loanId);
  const fileName = `sanction-letter-${ctx.accountNumber}.pdf`;
  const filePath = path.join(dir, fileName);

  await writePdf(filePath, (doc) => {
    drawHeader(doc, "SANCTION LETTER");

    doc.text(`Date: ${formatDate(ctx.sanctionDate)}`);
    doc.text(`Ref: ${ctx.accountNumber}`);
    doc.moveDown();

    doc.text(`To,`);
    doc.text(ctx.clientName);
    if (ctx.businessName) doc.text(ctx.businessName);
    doc.text(ctx.address);
    doc.moveDown();

    doc.text(`Dear ${ctx.clientName},`);
    doc.moveDown(0.5);
    doc.text(
      `We are pleased to inform you that your application for a ${ctx.productName} has been sanctioned subject to the terms and conditions set out below and in the enclosed Key Fact Statement (KFS) and Loan Agreement.`
    );
    doc.moveDown();

    doc.font("Helvetica-Bold").text("Sanction Summary");
    doc.font("Helvetica");
    doc.moveDown(0.3);
    const rows: [string, string][] = [
      ["Loan Account No.", ctx.accountNumber],
      ["Product", `${ctx.productName} (${ctx.productCode})`],
      ["Sanctioned Amount", formatINR(ctx.sanctionedAmount)],
      ["Rate of Interest", `${ctx.interestRate}% p.a. (${ctx.interestMethod.replace(/_/g, " ")})`],
      ["Tenure", `${ctx.tenureMonths} months`],
      ["EMI Amount", formatINR(ctx.emiAmount)],
      ["First EMI Date", formatDate(ctx.firstEmiDate)],
      ["Maturity Date", formatDate(ctx.maturityDate)],
      ["Processing Fee", formatINR(ctx.processingFee)],
      ["GST on Processing Fee", formatINR(ctx.processingFeeGst)],
      ["Total Amount Payable", formatINR(ctx.totalPayable)],
      ["Total Interest", formatINR(ctx.totalInterest)],
    ];
    if (ctx.tdsApplicable) {
      rows.push(["TDS on Interest", `${ctx.tdsRate}% (as applicable per Income Tax Act)`]);
    }
    for (const [label, value] of rows) {
      doc.text(`${label}: ${value}`);
    }

    doc.moveDown();
    doc.text(
      "Please sign and return the Loan Agreement. Disbursement is subject to completion of documentation and compliance requirements."
    );
    doc.moveDown(2);
    doc.text("Authorised Signatory");
    doc.text("Captree Finance");
    drawFooter(doc);
  });

  return { filePath, fileName };
}

export async function generateKfsPdf(
  ctx: LoanDocumentContext,
  loanId: string
): Promise<{ filePath: string; fileName: string }> {
  const dir = ensureLoanUploadDir(loanId);
  const fileName = `kfs-${ctx.accountNumber}.pdf`;
  const filePath = path.join(dir, fileName);

  const apr =
    ctx.tenureMonths > 0
      ? ((ctx.totalInterest / ctx.sanctionedAmount) * (12 / ctx.tenureMonths) * 100).toFixed(2)
      : "0.00";

  await writePdf(filePath, (doc) => {
    drawHeader(doc, "KEY FACT STATEMENT (KFS)");

    doc.fontSize(9).text(
      "As per RBI/NBFC disclosure norms — please read carefully before accepting the loan.",
      { align: "center" }
    );
    doc.moveDown();

    doc.font("Helvetica-Bold").fontSize(11).text("Part 1 — Loan Details");
    doc.font("Helvetica").fontSize(10);
    doc.moveDown(0.3);

    const part1: [string, string][] = [
      ["Loan Account Number", ctx.accountNumber],
      ["Type of Loan", ctx.productName],
      ["Loan Amount (INR)", formatINR(ctx.sanctionedAmount)],
      ["Interest Rate (% p.a.)", `${ctx.interestRate}%`],
      ["Interest Type", ctx.interestMethod.replace(/_/g, " ")],
      ["Tenure (months)", String(ctx.tenureMonths)],
      ["Instalment Type", "EMI (Principal + Interest)"],
      ["EMI Amount (INR)", formatINR(ctx.emiAmount)],
      ["Number of Instalments", String(ctx.tenureMonths)],
      ["First EMI Date", formatDate(ctx.firstEmiDate)],
    ];
    for (const [k, v] of part1) doc.text(`${k}: ${v}`);

    doc.moveDown();
    doc.font("Helvetica-Bold").fontSize(11).text("Part 2 — Fee & Charges");
    doc.font("Helvetica").fontSize(10);
    doc.moveDown(0.3);
    doc.text(`Processing Fee: ${formatINR(ctx.processingFee)}`);
    doc.text(`GST on Processing Fee: ${formatINR(ctx.processingFeeGst)}`);
    doc.text(`Prepayment Penalty: ${ctx.prepaymentPenalty}`);
    doc.text(`Late Payment Charge: ${ctx.latePaymentCharge}`);
    if (ctx.tdsApplicable) {
      doc.text(`TDS Deduction: ${ctx.tdsRate}% on interest component (Business Loan)`);
    }

    doc.moveDown();
    doc.font("Helvetica-Bold").fontSize(11).text("Part 3 — Total Cost");
    doc.font("Helvetica").fontSize(10);
    doc.moveDown(0.3);
    doc.text(`Total Interest Payable: ${formatINR(ctx.totalInterest)}`);
    doc.text(`Total Amount Payable (Principal + Interest): ${formatINR(ctx.totalPayable)}`);
    doc.text(`Indicative APR: ${apr}% p.a.`);

    doc.moveDown();
    doc.font("Helvetica-Bold").text("Borrower Acknowledgement");
    doc.font("Helvetica");
    doc.text(
      "I/We have read and understood the terms of this Key Fact Statement including all fees, charges, and repayment obligations."
    );
    doc.moveDown(2);
    doc.text("Borrower Signature: _________________________    Date: __________");
    drawFooter(doc);
  });

  return { filePath, fileName };
}

export async function generateLoanAgreementPdf(
  ctx: LoanDocumentContext,
  loanId: string
): Promise<{ filePath: string; fileName: string }> {
  const dir = ensureLoanUploadDir(loanId);
  const fileName = `loan-agreement-${ctx.accountNumber}.pdf`;
  const filePath = path.join(dir, fileName);

  await writePdf(filePath, (doc) => {
    drawHeader(doc, "LOAN AGREEMENT / PROMISSORY NOTE");

    doc.text(`Account No.: ${ctx.accountNumber}`);
    doc.text(`Date: ${formatDate(ctx.sanctionDate)}`);
    doc.moveDown();

    doc.font("Helvetica-Bold").text("Parties");
    doc.font("Helvetica");
    doc.text(`Lender: Captree Finance (NBFC)`);
    doc.text(
      `Borrower: ${ctx.clientName}${ctx.businessName ? ` (${ctx.businessName})` : ""}, PAN: ${ctx.pan}, Client Code: ${ctx.clientCode}`
    );
    doc.moveDown();

    doc.font("Helvetica-Bold").text("1. Facility");
    doc.font("Helvetica");
    doc.text(
      `The Lender agrees to lend and the Borrower agrees to borrow ${formatINR(ctx.sanctionedAmount)} under the ${ctx.productName} facility at ${ctx.interestRate}% per annum on ${ctx.interestMethod.replace(/_/g, " ")} basis, repayable in ${ctx.tenureMonths} monthly EMIs of ${formatINR(ctx.emiAmount)} each commencing ${formatDate(ctx.firstEmiDate)}.`
    );
    doc.moveDown();

    doc.font("Helvetica-Bold").text("2. Repayment");
    doc.font("Helvetica");
    doc.text(
      "The Borrower shall pay all EMIs on or before the due dates as per the repayment schedule. Late payments attract charges as disclosed in the KFS."
    );
    doc.moveDown();

    if (ctx.tdsApplicable) {
      doc.font("Helvetica-Bold").text("3. Tax Deducted at Source (TDS)");
      doc.font("Helvetica");
      doc.text(
        `TDS at ${ctx.tdsRate}% shall be deducted on the interest component of each EMI as per Section 194A of the Income Tax Act, 1961, where applicable. The Borrower shall provide valid PAN and cooperate in TDS compliance.`
      );
      doc.moveDown();
    }

    doc.font("Helvetica-Bold").text(`${ctx.tdsApplicable ? "4" : "3"}. Default`);
    doc.font("Helvetica");
    doc.text(
      "Failure to pay any instalment within the grace period constitutes an event of default. The Lender may recall the facility and take recovery action as per applicable law."
    );
    doc.moveDown();

    doc.font("Helvetica-Bold").text(`${ctx.tdsApplicable ? "5" : "4"}. Governing Law`);
    doc.font("Helvetica");
    doc.text("This Agreement is governed by the laws of India. Courts at the Lender's registered office shall have jurisdiction.");
    doc.moveDown(2);

    doc.text("BORROWER                                    LENDER");
    doc.moveDown(2);
    doc.text("_________________________                   Captree Finance");
    doc.text(`${ctx.clientName}`);
    drawFooter(doc);
  });

  return { filePath, fileName };
}

export function getPublicLoanDocUrl(loanId: string, fileName: string): string {
  return `/uploads/loans/${loanId}/${fileName}`;
}
