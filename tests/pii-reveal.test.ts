import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CaseDetailPage from "@/app/cases/[id]/page";
import { prisma } from "@/kernel/db";
import { mask, PII_FIELDS } from "@/kernel/pii";
import { SESSION_COOKIE } from "@/kernel/session";

const ana = "user-analyst-1";
const robin = "user-approver-2";
const reason = "Verify supporting documents";
const cookieValues = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined,
  }),
}));

const pii = {
  taxId: "TEST-TAX-123",
  documentNumber: "TEST-DOC-123",
  dateOfBirth: "1990-02-03",
  email: "applicant@example.invalid",
  phone: "+1-555-0100",
  address: "100 Fixture Street",
};

describe("case detail PII reveal", () => {
  let caseId: string;

  beforeEach(async () => {
    vi.stubGlobal("React", React);
    const record = await prisma.case.create({
      data: {
        ...pii,
        reference: `PII-TEST-${crypto.randomUUID()}`,
        applicantName: "Fixture Applicant",
        country: "Testlandia",
        riskScore: 10,
      },
    });
    caseId = record.id;
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    cookieValues.clear();
    await prisma.case.delete({ where: { id: caseId } });
  });

  function recordReveal(createdAt = new Date()) {
    return prisma.auditLog.create({
      data: {
        actorId: ana,
        actorName: "Ana Analyst",
        actorRole: "analyst",
        action: "case.pii_reveal",
        targetType: "Case",
        targetId: caseId,
        reason,
        createdAt,
      },
    });
  }

  async function expectReveal(actorId: string, revealed: boolean) {
    cookieValues.set(SESSION_COOKIE, actorId);
    const html = renderToStaticMarkup(await CaseDetailPage({
      params: Promise.resolve({ id: caseId }),
      searchParams: Promise.resolve({}),
    }));

    for (const field of PII_FIELDS) {
      expect(html).toContain(`>${revealed ? pii[field] : mask(pii[field])}</dd>`);
      if (!revealed) expect(html).not.toContain(pii[field]);
    }
    if (revealed) {
      expect(html).toContain(`Reason logged: “${reason}”`);
    } else {
      expect(html).not.toContain("Reason logged:");
    }

    const read = await prisma.auditLog.findFirstOrThrow({
      where: { actorId, targetType: "Case", targetId: caseId, action: "case.read" },
    });
    expect(JSON.parse(read.metadata ?? "{}")).toMatchObject({ piiRevealed: revealed });
  }

  it("stays masked with a forged legacy cookie and no reveal audit row", async () => {
    cookieValues.set(`reveal_${caseId}`, "Untrusted cookie");
    await expectReveal(ana, false);
  });

  it("stays masked after switching from Ana to Robin", async () => {
    await recordReveal();
    cookieValues.set(`reveal_${caseId}`, reason);
    await expectReveal(robin, false);
  });

  it("unmasks from the actor's own recent audit row without a cookie", async () => {
    await recordReveal();
    await expectReveal(ana, true);
  });

  it("stays masked when the actor's reveal is over five minutes old", async () => {
    await recordReveal(new Date(Date.now() - 301_000));
    cookieValues.set(`reveal_${caseId}`, reason);
    await expectReveal(ana, false);
  });
});
