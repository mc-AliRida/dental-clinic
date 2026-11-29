import bcrypt from "bcryptjs";
import { beforeAll, describe, expect, it } from "vitest";
import { BCRYPT_COST } from "@/lib/auth/password";
import { UnauthorizedError } from "@/lib/errors";
import { AuthService } from "./auth.service";

let service: AuthService;

beforeAll(async () => {
  const password_hash = await bcrypt.hash("Password123!", BCRYPT_COST);
  service = new AuthService({
    findByEmail: async (email) =>
      email === "dr.manal@clinic.test" ? { id: "dentist-1", password_hash } : null,
  });
});

describe("AuthService.login", () => {
  it("logs in with the right password", async () => {
    await expect(service.login("dr.manal@clinic.test", "Password123!")).resolves.toEqual({
      id: "dentist-1",
    });
  });

  it("rejects a wrong password", async () => {
    await expect(service.login("dr.manal@clinic.test", "wrong")).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("gives the same error for an unknown email as for a wrong password", async () => {
    const wrongPassword = await service.login("dr.manal@clinic.test", "wrong").catch((e) => e);
    const unknownEmail = await service.login("nobody@clinic.test", "wrong").catch((e) => e);
    expect(unknownEmail).toBeInstanceOf(UnauthorizedError);
    expect(unknownEmail.message).toBe(wrongPassword.message);
  });
});