export const UserRole = {
  ADMIN: "admin",
  MANAGER: "manager",
  STAFF: "staff",
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const ClientType = {
  INDIVIDUAL: "individual",
  BUSINESS: "business",
} as const;

export type ClientType = (typeof ClientType)[keyof typeof ClientType];

export const IncomeSlab = {
  BELOW_2_5L: "below_2.5L",
  FROM_2_5L_TO_5L: "2.5L_to_5L",
  FROM_5L_TO_10L: "5L_to_10L",
  ABOVE_10L: "above_10L",
} as const;

export type IncomeSlab = (typeof IncomeSlab)[keyof typeof IncomeSlab];

export const ProductCategory = {
  LOAN: "loan",
  OD: "od",
  INVESTMENT: "investment",
} as const;

export type ProductCategory =
  (typeof ProductCategory)[keyof typeof ProductCategory];

export const RepaymentType = {
  EMI: "emi_principal_interest",
  INTEREST_ONLY: "interest_only",
  BULLET: "bullet",
} as const;

export type RepaymentType = (typeof RepaymentType)[keyof typeof RepaymentType];

export const InterestMethod = {
  REDUCING_BALANCE: "reducing_balance",
  FLAT_RATE: "flat_rate",
  SIMPLE_INTEREST: "simple_interest",
} as const;

export type InterestMethod =
  (typeof InterestMethod)[keyof typeof InterestMethod];

export const ProductStatus = {
  DRAFT: "draft",
  ACTIVE: "active",
  INACTIVE: "inactive",
} as const;

export type ProductStatus = (typeof ProductStatus)[keyof typeof ProductStatus];

export const LoanStatus = {
  DRAFT: "draft",
  SANCTIONED: "sanctioned",
  ACTIVE: "active",
  CLOSED: "closed",
  WRITTEN_OFF: "written_off",
} as const;

export type LoanStatus = (typeof LoanStatus)[keyof typeof LoanStatus];

export const InstalmentStatus = {
  PENDING: "pending",
  PAID: "paid",
  OVERDUE: "overdue",
  PARTIAL: "partial",
  WAIVED: "waived",
} as const;

export type InstalmentStatus =
  (typeof InstalmentStatus)[keyof typeof InstalmentStatus];

export const PaymentMode = {
  NEFT: "neft",
  UPI: "upi",
  CASH: "cash",
  CHEQUE: "cheque",
  OTHER: "other",
} as const;

export type PaymentMode = (typeof PaymentMode)[keyof typeof PaymentMode];

export const LoanDocumentType = {
  SANCTION_LETTER: "sanction_letter",
  KFS: "kfs",
  LOAN_AGREEMENT: "loan_agreement",
} as const;

export type LoanDocumentType =
  (typeof LoanDocumentType)[keyof typeof LoanDocumentType];

export const KycDocumentType = {
  PHOTO: "photo",
  AADHAAR_FRONT: "aadhaar_front",
  AADHAAR_BACK: "aadhaar_back",
  PAN: "pan",
  CIBIL: "cibil",
  OTHER: "other",
} as const;

export type KycDocumentType =
  (typeof KycDocumentType)[keyof typeof KycDocumentType];

export const BankAccountType = {
  SAVINGS: "savings",
  CURRENT: "current",
  OD: "od",
} as const;

export type BankAccountType =
  (typeof BankAccountType)[keyof typeof BankAccountType];
