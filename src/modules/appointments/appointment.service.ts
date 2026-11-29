import { ConflictError, ExclusionViolationError, NotFoundError } from "@/lib/errors";
import { toAppointmentDto } from "./appointment.mapper";
import type { AppointmentRecord, AppointmentRepository } from "./appointment.repository";
import type { CreateAppointmentInput, UpdateAppointmentInput } from "./appointment.schema";

const MINUTE = 60_000;
const OVERLAP_MESSAGE = "This time overlaps another appointment";

/** The only thing this service needs from the patients module. */
export interface PatientLookup {
  findById(id: string): Promise<unknown>;
}

// Service layer: business rules only. No Prisma, no HTTP.
export class AppointmentService {
  constructor(
    private readonly repo: AppointmentRepository,
    private readonly patients: PatientLookup,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private conflict(clash: AppointmentRecord | null) {
    return new ConflictError(
      OVERLAP_MESSAGE,
      clash ? { clashingAppointment: toAppointmentDto(clash) } : {},
    );
  }

  private async getOwned(dentistId: string, id: string) {
    const appointment = await this.repo.findById(id);
    if (!appointment || appointment.dentist_id !== dentistId) throw new NotFoundError("Appointment");
    return appointment;
  }

  async book(dentistId: string, input: CreateAppointmentInput) {
    if (!(await this.patients.findById(input.patient_id))) throw new NotFoundError("Patient");

    const start = input.start_time;
    const end = new Date(start.getTime() + input.duration_minutes * MINUTE);

    // Friendly path: a 409 that names the clashing appointment.
    const clash = await this.repo.findOverlapping(dentistId, start, end);
    if (clash) throw this.conflict(clash);

    // The database exclusion constraint is the real guard: two simultaneous bookings can both
    // pass the check above, and the second insert is rejected here.
    try {
      return await this.repo.create({
        patient_id: input.patient_id,
        dentist_id: dentistId,
        start_time: start,
        end_time: end,
      });
    } catch (error) {
      if (error instanceof ExclusionViolationError) {
        throw this.conflict(await this.repo.findOverlapping(dentistId, start, end));
      }
      throw error;
    }
  }

  schedule(dentistId: string, from: Date, to: Date) {
    return this.repo.listBetween(dentistId, from, to);
  }

  async reschedule(dentistId: string, id: string, input: UpdateAppointmentInput) {
    const current = await this.getOwned(dentistId, id);
    if (current.status !== "SCHEDULED") {
      throw new ConflictError("Only scheduled appointments can be rescheduled");
    }

    const currentMinutes = Math.round(
      (current.end_time.getTime() - current.start_time.getTime()) / MINUTE,
    );
    const start = input.start_time ?? current.start_time;
    const end = new Date(start.getTime() + (input.duration_minutes ?? currentMinutes) * MINUTE);

    // excludeId: an appointment never clashes with itself.
    const clash = await this.repo.findOverlapping(dentistId, start, end, id);
    if (clash) throw this.conflict(clash);

    try {
      return await this.repo.reschedule(id, start, end);
    } catch (error) {
      if (error instanceof ExclusionViolationError) {
        throw this.conflict(await this.repo.findOverlapping(dentistId, start, end, id));
      }
      throw error;
    }
  }

  async cancel(dentistId: string, id: string) {
    const current = await this.getOwned(dentistId, id);
    if (current.status === "CANCELED") throw new ConflictError("Appointment is already canceled");
    if (current.status === "COMPLETED") throw new ConflictError("Appointment is already completed");
    const now = this.now();
    if (current.start_time <= now) throw new ConflictError("Appointment is already in the past");
    return this.repo.cancel(id, now);
  }

  async upcomingForPatient(patientId: string) {
    if (!(await this.patients.findById(patientId))) throw new NotFoundError("Patient");
    return this.repo.listUpcomingForPatient(patientId, this.now());
  }
}