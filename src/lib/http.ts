import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

/** One place that turns any thrown error into the contract's error body: { status, message, ... } */
export function handleError(error: unknown) {
  if (error instanceof ZodError) {
    const errors = error.issues.map((issue) => {
      const field = issue.path.join(".") || undefined;
      return { field, message: field ? `${field}: ${issue.message}` : issue.message };
    });
    // The contract's shape (first problem) plus the full list, so a form can show every bad field at once.
    return NextResponse.json(
      { status: 400, field: errors[0].field, message: errors[0].message, errors },
      { status: 400 },
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { status: 400, message: "Request body is not valid JSON" },
      { status: 400 },
    );
  }

  if (error instanceof AppError) {
    return NextResponse.json(
      { status: error.status, message: error.message, ...error.extra },
      { status: error.status },
    );
  }

  logger.error({ err: error }, "unhandled error"); // logged here, never sent to the client
  return NextResponse.json(
    { status: 500, message: "Internal server error" },
    { status: 500 },
  );
}