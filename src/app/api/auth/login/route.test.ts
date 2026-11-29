import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/auth", () => ({
  signSession: vi
    .fn()
    .mockResolvedValue({ token: "test-token", expiresAt: "2030-01-01T00:00:00.000Z" }),
}));
vi.mock("@/modules/auth", () => ({ authService: { login: vi.fn() } }));

import { UnauthorizedError } from "@/lib/errors";
import { resetRateLimits } from "@/lib/rate-limit";
import { authService } from "@/modules/auth";
import { POST } from "./route";

const login = vi.mocked(authService.login);

function post(email: string, forwardedFor?: string) {
  return POST(
    new NextRequest("http://localhost/api/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(forwardedFor ? { "x-forwarded-for": forwardedFor } : {}),
      },
      body: JSON.stringify({ email, password: "whatever" }),
    }),
    undefined,
  );
}

beforeEach(() => {
  resetRateLimits();
  login.mockReset();
  login.mockRejectedValue(new UnauthorizedError("Wrong email or password"));
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/auth/login", () => {
  it("returns 200 with a token and its expiry for the right password", async () => {
    login.mockResolvedValue({ id: "dentist-1" });
    const response = await post("dr.manal@clinic.test");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      token: "test-token",
      expiresAt: "2030-01-01T00:00:00.000Z",
    });
  });

  it("returns 401 with the generic message for a wrong password", async () => {
    const response = await post("dr.manal@clinic.test");
    expect(response.status).toBe(401);
    expect((await response.json()).message).toBe("Wrong email or password");
  });

  it("limits one trusted IP to 5 failures, then answers 429 with Retry-After", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    for (let i = 0; i < 5; i++) {
      expect((await post(`user${i}@clinic.test`, "5.5.5.5")).status).toBe(401);
    }
    const blocked = await post("another@clinic.test", "5.5.5.5");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("ignores spoofed x-forwarded-for entries when a trusted proxy is configured", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    for (let i = 0; i < 5; i++) await post(`u${i}@clinic.test`, `fake-${i}, 6.6.6.6`);
    expect((await post("x@clinic.test", "fake-99, 6.6.6.6")).status).toBe(429);
  });

  it("limits one email to 10 failures even when the IP changes", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    for (let i = 0; i < 10; i++) {
      expect((await post("dr.manal@clinic.test", `10.0.0.${i}`)).status).toBe(401);
    }
    expect((await post("dr.manal@clinic.test", "10.0.0.200")).status).toBe(429);
  });

  it("does not trust x-forwarded-for without a trusted proxy, but still limits per email", async () => {
    for (let i = 0; i < 10; i++) await post("dr.manal@clinic.test", `spoof-${i}`);
    expect((await post("dr.manal@clinic.test", "spoof-new")).status).toBe(429);
  });
});