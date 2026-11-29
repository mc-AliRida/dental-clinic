import { DUMMY_HASH, verifyPassword } from "@/lib/auth/password";
import { UnauthorizedError } from "@/lib/errors";
import type { AuthRepository } from "./auth.repository";

export class AuthService {
  constructor(private readonly repo: AuthRepository) {}

  async login(email: string, password: string) {
    const dentist = await this.repo.findByEmail(email);
    // Always run one compare, so an unknown email takes as long as a wrong password.
    const matches = await verifyPassword(password, dentist?.password_hash ?? DUMMY_HASH);
    if (!dentist || !matches) throw new UnauthorizedError("Invalid email or password");
    return { id: dentist.id };
  }
}