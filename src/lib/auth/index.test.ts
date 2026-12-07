import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/errors";
import { requireAuth, signSession } from "./index";

const SECRET = "x".repeat(48);
const asKey = (secret: string) => new TextEncoder().encode(secret);
const withHeader = (authorization?: string) =>
  new Request("http://localhost/x", { headers: authorization ? { authorization } : {} });

beforeAll(() => vi.stubEnv("JWT_SECRET", SECRET));
afterAll(() => vi.unstubAllEnvs());

describe("signSession", () => {
  it("returns a token that expires in about 8 hours", async () => {
    const { expiresAt } = await signSession("dentist-1");
    const hours = (Date.parse(expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(7.9);
    expect(hours).toBeLessThanOrEqual(8);
  });
});

describe("requireAuth", () => {
  it("accepts a valid token and returns the dentist id", async () => {
    const { token } = await signSession("dentist-1");
    await expect(requireAuth(withHeader(`Bearer ${token}`))).resolves.toEqual({
      dentistId: "dentist-1",
    });
  });

  it("rejects a missing Authorization header", async () => {
    await expect(requireAuth(withHeader())).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("rejects a header that is not a Bearer token", async () => {
    await expect(requireAuth(withHeader("Basic abc"))).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("rejects a malformed token", async () => {
    await expect(requireAuth(withHeader("Bearer not-a-token"))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("rejects a tampered token", async () => {
    const { token } = await signSession("dentist-1");
    const [header, payload, signature] = token.split(".");
    const tampered = [header, payload, (signature[0] === "A" ? "B" : "A") + signature.slice(1)].join(".");
    await expect(requireAuth(withHeader(`Bearer ${tampered}`))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("rejects a token signed with another secret", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("dentist-1")
      .setExpirationTime("1h")
      .sign(asKey("y".repeat(48)));
    await expect(requireAuth(withHeader(`Bearer ${token}`))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("rejects an expired token", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("dentist-1")
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(asKey(SECRET));
    await expect(requireAuth(withHeader(`Bearer ${token}`))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

    it("rejects a token signed with the right secret but with no subject", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(asKey(SECRET));
    await expect(requireAuth(withHeader(`Bearer ${token}`))).rejects.toBeInstanceOf(UnauthorizedError);
  });
});