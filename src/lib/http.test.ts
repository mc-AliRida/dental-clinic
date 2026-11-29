import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { ConflictError, NotFoundError, UnauthorizedError } from "@/lib/errors";
import { handleError } from "./http";

describe("handleError", () => {
  it("returns every validation issue, plus the first in the contract's shape", async () => {
    const result = z.object({ firstName: z.string(), phoneNumber: z.string() }).safeParse({});
    const response = handleError(result.error);
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.status).toBe(400);
    expect(body.field).toBe("firstName");
    expect(body.errors.map((e: { field: string }) => e.field)).toEqual(["firstName", "phoneNumber"]);
  });

  it("uses { status, message } for domain errors, with no `error` key", async () => {
    for (const [error, status] of [
      [new NotFoundError("Patient"), 404],
      [new ConflictError("Duplicate"), 409],
      [new UnauthorizedError("Missing or invalid token"), 401],
    ] as const) {
      const response = handleError(error);
      const body = await response.json();
      expect(response.status).toBe(status);
      expect(body.status).toBe(status);
      expect(typeof body.message).toBe("string");
      expect(body).not.toHaveProperty("error");
    }
  });

  it("returns 400 with { status, message } for malformed JSON", async () => {
    const response = handleError(new SyntaxError("Unexpected token"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ status: 400, message: "Request body is not valid JSON" });
  });

  it("returns a generic 500 and does not leak the real error", async () => {
    const response = handleError(new Error("secret database detail"));
    const text = JSON.stringify(await response.json());
    expect(response.status).toBe(500);
    expect(text).not.toContain("secret database detail");
  });
});