import { randomUUID } from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import CaseDetailPage from "@/app/cases/[id]/page";
import ErrorPage from "@/app/error";
import { prisma } from "@/kernel/db";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => name === "poc_actor_id" ? { value: "user-analyst-1" } : undefined,
  }),
}));

afterEach(() => vi.unstubAllGlobals());

describe("case errors", () => {
  it("returns a not-found response for an unknown case without auditing a read or denial", async () => {
    const id = randomUUID();
    const result = await CaseDetailPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({}),
    }).catch((error: unknown) => error);

    expect(await prisma.auditLog.count({ where: { targetType: "Case", targetId: id } })).toBe(0);
    expect(result).toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  it("does not claim a request failure was an audited denial", () => {
    vi.stubGlobal("React", React);
    const html = renderToStaticMarkup(React.createElement(ErrorPage, {
      error: new Error("The requested assignee does not exist"),
      reset: vi.fn(),
    }));

    expect(html).not.toContain("The denial has been written to the audit log");
  });
});
