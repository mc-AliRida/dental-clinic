import { AppError, ConflictError, NotFoundError, UniqueViolationError } from "@/lib/errors";
import type { CreateReportData, HealthReportRepository } from "./health-report.repository";

export interface PatientLookup {
  findById(id: string): Promise<{ id: string } | null>;
}
export interface AppointmentLookup {
  findById(id: string): Promise<{ id: string; patient_id: string } | null>;
}

type CreateInput = Omit<CreateReportData, "patient_id">;

const DUPLICATE = "This appointment already has a health report";

export class HealthReportService {
  constructor(
    private readonly repo: HealthReportRepository,
    private readonly patients: PatientLookup,
    private readonly appointments: AppointmentLookup,
  ) {}

  private async requirePatient(id: string) {
    if (!(await this.patients.findById(id))) throw new NotFoundError("Patient");
  }

  async create(patientId: string, input: CreateInput) {
    await this.requirePatient(patientId);

    if (input.appointment_id) {
      const appointment = await this.appointments.findById(input.appointment_id);
      if (!appointment || appointment.patient_id !== patientId) {
        throw new AppError(400, "VALIDATION_ERROR", "appointmentId must be an appointment of this patient", {
          field: "appointmentId",
        });
      }
      if (await this.repo.findByAppointmentId(input.appointment_id)) {
        throw new ConflictError(DUPLICATE);
      }
    }

    try {
      return await this.repo.create({ ...input, patient_id: patientId });
    } catch (e) {
      if (e instanceof UniqueViolationError) throw new ConflictError(DUPLICATE);
      throw e;
    }
  }

  async listForPatient(patientId: string) {
    await this.requirePatient(patientId);
    return this.repo.listByPatient(patientId);
  }

  async addNote(reportId: string, noteText: string) {
    if (!(await this.repo.findById(reportId))) throw new NotFoundError("Health report");
    return this.repo.addNote(reportId, noteText);
  }
}