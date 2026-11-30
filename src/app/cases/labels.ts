import type { PiiField } from "@/kernel/pii";

export const CASE_STATUSES = [
  "pending",
  "in_review",
  "approved",
  "rejected",
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export interface CaseStatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
}

const DEFAULT_STATUS_STYLE = {
  badgeClass: "bg-slate-100 text-slate-700 ring-slate-500/20",
  dotClass: "bg-slate-400",
};

export const CASE_STATUS_META: Record<CaseStatus, CaseStatusMeta> = {
  pending: {
    label: "Pending",
    badgeClass: "bg-amber-50 text-amber-800 ring-amber-600/20",
    dotClass: "bg-amber-500",
  },
  in_review: {
    label: "In review",
    badgeClass: "bg-blue-50 text-blue-700 ring-blue-600/20",
    dotClass: "bg-blue-500",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    dotClass: "bg-emerald-500",
  },
  rejected: {
    label: "Rejected",
    badgeClass: "bg-red-50 text-red-700 ring-red-600/20",
    dotClass: "bg-red-500",
  },
};

export function getCaseStatusMeta(status: string): CaseStatusMeta {
  if (status in CASE_STATUS_META) {
    return CASE_STATUS_META[status as CaseStatus];
  }
  const normalized = status.replace(/_/g, " ").trim();
  const label = normalized
    ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
    : "Unknown";
  return { label, ...DEFAULT_STATUS_STYLE };
}

export function formatCaseStatus(status: string): string {
  return getCaseStatusMeta(status).label;
}

export const PII_FIELD_LABELS: Record<PiiField, string> = {
  taxId: "Tax ID",
  documentNumber: "Document number",
  dateOfBirth: "Date of birth",
  email: "Email",
  phone: "Phone",
  address: "Address",
};

export function formatPiiField(field: PiiField): string {
  return PII_FIELD_LABELS[field];
}
