import { describe, expect, it } from "vitest";
import { PII_FIELDS } from "@/kernel/pii";
import {
  CASE_STATUSES,
  formatCaseStatus,
  formatPiiField,
  getCaseStatusMeta,
} from "@/app/cases/labels";

describe("case presentation labels", () => {
  it("formats every PII field as a human-readable label", () => {
    expect(formatPiiField("taxId")).toBe("Tax ID");
    expect(formatPiiField("documentNumber")).toBe("Document number");
    expect(formatPiiField("dateOfBirth")).toBe("Date of birth");
    expect(formatPiiField("email")).toBe("Email");
    expect(formatPiiField("phone")).toBe("Phone");
    expect(formatPiiField("address")).toBe("Address");

    for (const field of PII_FIELDS) {
      expect(formatPiiField(field)).toBeTruthy();
    }
  });

  it("formats every known case status with a label and badge styles", () => {
    expect(formatCaseStatus("pending")).toBe("Pending");
    expect(formatCaseStatus("in_review")).toBe("In review");
    expect(formatCaseStatus("approved")).toBe("Approved");
    expect(formatCaseStatus("rejected")).toBe("Rejected");

    for (const status of CASE_STATUSES) {
      const meta = getCaseStatusMeta(status);
      expect(meta.badgeClass).toContain("bg-");
      expect(meta.dotClass).toContain("bg-");
    }
  });

  it("falls back cleanly for unknown status values", () => {
    expect(formatCaseStatus("under_investigation")).toBe("Under investigation");
    expect(formatCaseStatus("")).toBe("Unknown");
  });
});
