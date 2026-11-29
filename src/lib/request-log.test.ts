import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { handleError } from "@/lib/http";
import { logger } from "@/lib/logger";
import { withRequestLog } from "@/lib/request-log";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function get(url = "http://localhost/api/test?q=secret-name", headers: Record<string, string> = {}) {
  return new NextRequest(url, { headers });
}

beforeEach(() => vi.clearAllMocks());

describe("withRequestLog", () => {
  it("sets a generated x-request-id header", async () => {
    const route = withRequestLog(async () => NextResponse.json({}));
    const response = await route(get(), undefined);
    expect(response.headers.get("x-request-id")).toMatch(UUID);
  });

  it("keeps a valid incoming id and replaces a fake or oversized one", async () => {
    const route = withRequestLog(async () => NextResponse.json({}));
    const valid = "11111111-1111-4111-8111-111111111111";
    expect((await route(get(undefined, { "x-request-id": valid }), undefined)).headers.get("x-request-id")).toBe(valid);

    const fake = "x".repeat(500);
    const replaced = (await route(get(undefined, { "x-request-id": fake }), undefined)).headers.get("x-request-id");
    expect(replaced).not.toBe(fake);
    expect(replaced).toMatch(UUID);
  });

  it("logs info for 2xx, warn for 4xx and error for 5xx", async () => {
    await withRequestLog(async () => NextResponse.json({}))(get(), undefined);
    expect(logger.info).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }), "request");

    await withRequestLog(async () => NextResponse.json({}, { status: 404 }))(get(), undefined);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ status: 404 }), "request rejected");

    await withRequestLog(async () => {
      throw new Error("boom");
    })(get(), undefined);
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), "request failed");
  });

  it("logs the path without the query string", async () => {
    await withRequestLog(async () => NextResponse.json({}))(get(), undefined);
    expect(logger.info).toHaveBeenCalledWith(expect.objectContaining({ path: "/api/test" }), "request");
  });

  it("returns 400, not 500, for malformed JSON", async () => {
    const route = withRequestLog(async (request) => {
      try {
        await request.json();
        return NextResponse.json({});
      } catch (error) {
        return handleError(error);
      }
    });
    const request = new NextRequest("http://localhost/api/test", { method: "POST", body: "{bad" });
    const response = await route(request, undefined);
    expect(response.status).toBe(400);
  });
});