import { describe, expect, it } from "vitest";
import { createHealthReportSchema } from "./health-report.schema";

const valid = { visitDate: "2026-10-14", treatmentPerformed: "Filling", clinicalNotes: "OK" };

describe("createHealthReportSchema", () => {
  it("accepts a valid report and defaults appointmentId to null", () => {
    const out = createHealthReportSchema.parse(valid);
    expect(out.appointment_id).toBeNull();
    expect(out.visit_date.toISOString()).toBe("2026-10-14T00:00:00.000Z");
  });

  it.each(["14/10/2026", "2026-02-31", "2026-13-01", "not a date", ""])(
    "rejects the bad date %j with a validation error, not a crash",
    (visitDate) => {
      const result = createHealthReportSchema.safeParse({ ...valid, visitDate });
      expect(result.success).toBe(false);
    },
  );

  it("rejects blank treatment and notes", () => {
    expect(createHealthReportSchema.safeParse({ ...valid, treatmentPerformed: "  " }).success).toBe(false);
    expect(createHealthReportSchema.safeParse({ ...valid, clinicalNotes: "" }).success).toBe(false);
  });

  it("rejects an appointmentId that is not a uuid", () => {
    expect(createHealthReportSchema.safeParse({ ...valid, appointmentId: "42" }).success).toBe(false);
  });
});