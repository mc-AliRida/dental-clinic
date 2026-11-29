import pino, { type DestinationStream } from "pino";

// Keys that must never reach the logs, in both spellings:
// snake_case (database) and camelCase (API).
const SENSITIVE_KEYS = [
  "password", "password_hash", "passwordHash",
  "token", "authorization", "cookie",
  "medical_alerts", "medicalAlerts",
  "clinical_notes", "clinicalNotes",
  "treatment_performed", "treatmentPerformed",
  "note_text", "noteText",
];

// A pino wildcard matches exactly one level, so cover the top level plus 1 and 2 levels deep.
// Rule that goes with it: never log whole request bodies.
export const REDACT_PATHS = SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]);

// Prisma and Postgres errors can carry real values ("Key (first_name)=(Ahmad)" in the message,
// `meta` or `detail`). For those, keep only the type, the code and the stack frames.
const DB_ERROR_KEYS = ["clientVersion", "meta", "detail"];

export function serializeError(err: unknown) {
  if (!(err instanceof Error)) return err;
  if (!DB_ERROR_KEYS.some((key) => key in err)) return pino.stdSerializers.err(err);
  const code = (err as { code?: unknown }).code;
  return {
    type: err.name,
    code: typeof code === "string" ? code : undefined,
    message: "database error (details omitted)",
    // The first stack line repeats the message, so keep only the "at ..." frames.
    stack: (err.stack ?? "")
      .split("\n")
      .filter((line) => line.trim().startsWith("at "))
      .join("\n"),
  };
}

const level = process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug");

export function createLogger(destination?: DestinationStream) {
  return pino(
    {
      level,
      base: undefined,
      serializers: { err: serializeError },
      redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    },
    destination,
  );
}

export const logger = createLogger();