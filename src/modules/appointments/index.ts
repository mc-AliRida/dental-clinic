import { patientRepository } from "@/modules/patients/patient.repository";
import { appointmentRepository } from "./appointment.repository";
import { AppointmentService } from "./appointment.service";

/** Composition root for the appointments module. */
export const appointmentService = new AppointmentService(appointmentRepository, patientRepository);