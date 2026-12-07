import type { AppointmentRecord } from "./appointment.repository";

export function toAppointmentDto(a: AppointmentRecord) {
  return {
    id: a.id,
    patientId: a.patient_id,
    patientName: `${a.patient.first_name} ${a.patient.last_name}`,
    startTime: a.start_time.toISOString(),
    endTime: a.end_time.toISOString(),
    durationMinutes: Math.round((a.end_time.getTime() - a.start_time.getTime()) / 60_000),
    status: a.status,
    cancelledAt: a.canceled_at ? a.canceled_at.toISOString() : null,
  };
}