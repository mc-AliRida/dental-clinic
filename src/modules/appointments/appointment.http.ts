import { ConflictError } from "@/lib/errors";
import { toAppointmentDto } from "./appointment.mapper";
import { AppointmentOverlapError } from "./appointment.service";

/** Turns the service's overlap error into the contract's 409 body, with clashingAppointment in API shape. */
export function overlapToConflict(error: unknown): unknown {
  if (error instanceof AppointmentOverlapError) {
    return new ConflictError(
      error.message,
      error.clashing ? { clashingAppointment: toAppointmentDto(error.clashing) } : {},
    );
  }
  return error;
}