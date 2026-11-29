import { NextResponse, type NextRequest } from "next/server";
import { AppError, UnauthorizedError } from "@/lib/errors";
import { handleError } from "@/lib/http";
import { withRequestLog } from "@/lib/request-log";
import { setSessionCookie, signSession } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import { clearFailures, loginKeys, recordFailure, retryAfterSeconds } from "@/lib/rate-limit";
import { authService } from "@/modules/auth";
import { loginSchema } from "@/modules/auth/auth.schema";

/** POST /api/auth/login: check credentials, set the session cookie */
export const POST = withRequestLog(async (request: NextRequest) => {
  try {
    const { email, password } = loginSchema.parse(await request.json());
    const keys = loginKeys(getClientIp(request.headers), email);

    const wait = Math.max(...keys.map(({ key, limit }) => retryAfterSeconds(key, limit)));
    if (wait > 0) {
      const response = handleError(
        new AppError(429, "TOO_MANY_ATTEMPTS", "Too many attempts, try again later"),
      );
      response.headers.set("Retry-After", String(wait));
      return response;
    }

    try {
      const dentist = await authService.login(email, password);
      keys.forEach(({ key }) => clearFailures(key));
      await setSessionCookie(await signSession(dentist.id));
      return NextResponse.json({ id: dentist.id });
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        keys.forEach(({ key, limit }) => recordFailure(key, limit));
      }
      throw error;
    }
  } catch (error) {
    return handleError(error);
  }
});