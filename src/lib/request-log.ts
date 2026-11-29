import type { NextRequest } from "next/server";
import { handleError } from "@/lib/http";
import { logger } from "@/lib/logger";

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Accept a client-sent id only if it is a UUID (so it is short and safe to log). */
export function resolveRequestId(incoming: string | null) {
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
}

type Handler<Context> = (request: NextRequest, context: Context) => Promise<Response> | Response;

/** Wraps a route handler: request id, one log line per request, safety net for thrown errors. */
export function withRequestLog<Context = unknown>(handler: Handler<Context>) {
  return async (request: NextRequest, context: Context) => {
    const requestId = resolveRequestId(request.headers.get("x-request-id"));
    const start = Date.now();

    let response: Response;
    try {
      response = await handler(request, context);
    } catch (error) {
      response = handleError(error);
    }
    response.headers.set("x-request-id", requestId);

    const entry = {
      requestId,
      method: request.method,
      path: request.nextUrl.pathname, // pathname only: the query string can hold personal data
      status: response.status,
      ms: Date.now() - start,
    };
    if (entry.status >= 500) logger.error(entry, "request failed");
    else if (entry.status >= 400) logger.warn(entry, "request rejected");
    else logger.info(entry, "request");

    return response;
  };
}