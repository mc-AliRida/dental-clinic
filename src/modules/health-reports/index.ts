import { patientRepository } from "@/modules/patients/patient.repository";
import { appointmentRepository } from "@/modules/appointments/appointment.repository";
import { healthReportRepository } from "./health-report.repository";
import { HealthReportService } from "./health-report.service";

export const healthReportService = new HealthReportService(
  healthReportRepository,
  patientRepository,
  appointmentRepository,
  () => new Date(),
  process.env.CLINIC_TIME_ZONE ?? "Asia/Beirut",
);