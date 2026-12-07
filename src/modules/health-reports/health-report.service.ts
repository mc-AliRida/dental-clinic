import { AppError, ConflictError, NotFoundError, UniqueViolationError } from "@/lib/errors";
import type { CreateReportData, HealthReportRepository } from "./health-report.repository";

export interface PatientLookup {
  findById(id: string): Promise<{ id: string } | null>;
}
export interface AppointmentLookup {
  findById(id: string): Promise<{ id: string; patient_id: string; status: string; start_time: Date } | null>;
}

type CreateInput = Omit<CreateReportData, "patient_id" | "author_id">;

const DUPLICATE = "This appointment already has a health report";
const invalid = (field: string, message: string) =>
  new AppError(400, "VALIDATION_ERROR", message, { field });

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** The calendar day (YYYY-MM-DD) of an instant in the clinic's time zone. */
export const clinicDay = (instant: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);

export class HealthReportService {
  constructor(
    private readonly repo: HealthReportRepository,
    private readonly patients: PatientLookup,
    private readonly appointments: AppointmentLookup,
    private readonly now: () => Date = () => new Date(),
    private readonly timeZone: string = "Asia/Beirut",
  ) {}

  private async requirePatient(id: string) {
    if (!(await this.patients.findById(id))) throw new NotFoundError("Patient");
  }

  // Patients belong to the whole clinic (any logged-in dentist can open any patient), so access is
  // not limited per dentist. What is recorded is WHO wrote each report and note (authorId).
  async create(patientId: string, authorId: string, input: CreateInput) {
    await this.requirePatient(patientId);
    const now = this.now();
    const visitDate = isoDate(input.visit_date);

    if (input.appointment_id) {
      const appointment = await this.appointments.findById(input.appointment_id);
      if (!appointment || appointment.patient_id !== patientId) {
        throw invalid("appointmentId", "appointmentId must be an appointment of this patient");
      }
      // A report means the visit happened.
      if (appointment.status === "CANCELLED") {
        throw invalid("appointmentId", "A report cannot be linked to a cancelled appointment");
      }
      if (appointment.start_time > now) {
        throw invalid("appointmentId", "A report cannot be linked to an appointment that has not happened yet");
      }
      const appointmentDay = clinicDay(appointment.start_time, this.timeZone);
      if (visitDate !== appointmentDay) {
        throw invalid("visitDate", `visitDate must match the appointment date (${appointmentDay})`);
      }
      if (await this.repo.findByAppointmentId(input.appointment_id)) throw new ConflictError(DUPLICATE);
    } else if (visitDate > clinicDay(now, this.timeZone)) {
      throw invalid("visitDate", "visitDate cannot be in the future");
    }

    try {
      return await this.repo.create({ ...input, patient_id: patientId, author_id: authorId });
    } catch (e) {
      if (e instanceof UniqueViolationError) throw new ConflictError(DUPLICATE);
      throw e;
    }
  }

  async listForPatient(patientId: string) {
    await this.requirePatient(patientId);
    return this.repo.listByPatient(patientId);
  }

  async addNote(reportId: string, authorId: string, noteText: string) {
    if (!(await this.repo.findById(reportId))) throw new NotFoundError("Health report");
    return this.repo.addNote(reportId, authorId, noteText);
  }
}