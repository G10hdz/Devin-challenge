import type { Case } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { recentAudit } from "@/kernel/audit";
import { prisma } from "@/kernel/db";

const { findCases } = vi.hoisted(() => ({
  findCases: vi.fn<() => Promise<Pick<Case, "id" | "reference">[]>>(),
}));

vi.mock("@/kernel/db", () => ({
  prisma: {
    auditLog: { findMany: vi.fn() },
    case: { findMany: findCases },
  },
}));

function auditRow(id: string, targetType: string, targetId: string) {
  return {
    id,
    targetType,
    targetId,
    actorId: "user-admin-1",
    actorName: "Sam Admin",
    actorRole: "admin",
    action: "case.read",
    reason: null,
    metadata: null,
    createdAt: new Date(),
  };
}

describe("recentAudit", () => {
  beforeEach(() => vi.resetAllMocks());

  it("resolves repeated and distinct case targets in one query without changing audit rows", async () => {
    const rows = [
      auditRow("1", "Case", "case-1"),
      auditRow("2", "Case", "case-2"),
      auditRow("3", "Case", "case-1"),
      auditRow("4", "CaseList", "case-1"),
      auditRow("5", "Case", "missing-case"),
    ];
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue(rows);
    findCases.mockResolvedValue([
      { id: "case-2", reference: "KYC-FAKE-1008" },
      { id: "case-1", reference: "KYC-FAKE-1007" },
    ]);

    await expect(recentAudit(200)).resolves.toEqual([
      { ...rows[0], caseReference: "KYC-FAKE-1007" },
      { ...rows[1], caseReference: "KYC-FAKE-1008" },
      { ...rows[2], caseReference: "KYC-FAKE-1007" },
      { ...rows[3], caseReference: undefined },
      { ...rows[4], caseReference: undefined },
    ]);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: "desc" }, take: 200 });
    expect(prisma.case.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.case.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["case-1", "case-2", "missing-case"] } },
      select: { id: true, reference: true },
    });
  });

  it("skips the case query when no target is a case", async () => {
    const row = auditRow("1", "CaseList", "queue");
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([row]);

    await expect(recentAudit()).resolves.toEqual([{ ...row, caseReference: undefined }]);
    expect(prisma.case.findMany).not.toHaveBeenCalled();
  });
});
