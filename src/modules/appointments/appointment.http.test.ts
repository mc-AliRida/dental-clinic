import { describe, expect, it } from "vitest";
import { ConflictError } from "@/lib/errors";
import { overlapToConflict } from "./appointment.http";
import { AppointmentOverlapError } from "./appointment.service";

const clash = {
  id: "a-1",
  patient_id: "p-1",
  dentist_id: "d-1",
  start_time: new Date("2030-03-04T10:00:00Z"),
  end_time: new Date("2030-03-04T10:30:00Z"),
  status: "SCHEDULED" as const,
  canceled_at: null,
  patient: { first_name: "Maya", last_name: "Haddad" },
};

describe("overlapToConflict", () => {
  it("puts the clashing appointment in API shape into the 409", () => {
    const mapped = overlapToConflict(new AppointmentOverlapError(clash)) as ConflictError;
    expect(mapped).toBeInstanceOf(ConflictError);
    expect(mapped.extra.clashingAppointment).toMatchObject({
      id: "a-1",
      patientName: "Maya Haddad",
      status: "SCHEDULED",
      cancelledAt: null,
    });
  });

  it("leaves every other error untouched", () => {
    const other = new Error("boom");
    expect(overlapToConflict(other)).toBe(other);
  });
});