import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "./logger";

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { logger: createLogger(stream), output: () => lines.join("") };
}

describe("logger", () => {
  it("redacts sensitive keys at the top level and nested, in both spellings", () => {
    const { logger, output } = capture();
    logger.info(
      {
        password: "secret-password",
        patient: { medical_alerts: "latex-allergy", medicalAlerts: "peanut-allergy", firstName: "Maya" },
        req: { body: { password_hash: "hash-value", clinicalNotes: "root-canal-notes" } },
        headers: { authorization: "Bearer abc.def.ghi" },
      },
      "test",
    );
    const out = output();
    for (const secret of [
      "secret-password", "latex-allergy", "peanut-allergy",
      "hash-value", "root-canal-notes", "abc.def.ghi",
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain("[redacted]");
    expect(out).toContain("Maya"); // harmless data is still logged
  });

  it("keeps database error details (real values) out of the log", () => {
    const { logger, output } = capture();
    const err = Object.assign(
      new Error("Unique constraint failed. Key (first_name)=(Ahmad) already exists"),
      { code: "P2002", meta: { target: ["first_name"] }, clientVersion: "7.0.0" },
    );
    logger.error({ err }, "unhandled error");
    const out = output();
    expect(out).not.toContain("Ahmad");
    expect(out).toContain("P2002");
  });

  it("still logs the message and stack of ordinary errors", () => {
    const { logger, output } = capture();
    logger.error({ err: new Error("something broke") }, "unhandled error");
    expect(output()).toContain("something broke");
  });
});