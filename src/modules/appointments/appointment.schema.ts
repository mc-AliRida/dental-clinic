import { z } from "zod";

const startTime = z
  .string()
  .datetime({ offset: true, message: "Use an ISO date and time, e.g. 2026-10-14T10:00:00Z" });
const durationMinutes = z.number().int().min(1).max(480); // contract: min 1; the 8-hour cap is a sanity limit

export const createAppointmentSchema = z
  .object({
    patientId: z.string().uuid("Invalid patient id"),
    startTime,
    durationMinutes,
  })
  .transform((v) => ({
    patient_id: v.patientId,
    start_time: new Date(v.startTime),
    duration_minutes: v.durationMinutes,
  }));

export const updateAppointmentSchema = z
  .object({ startTime: startTime.optional(), durationMinutes: durationMinutes.optional() })
  .refine(
    (v) => v.startTime !== undefined || v.durationMinutes !== undefined,
    "at least one field is required",
  )
  .transform((v) => ({
    start_time: v.startTime ? new Date(v.startTime) : undefined,
    duration_minutes: v.durationMinutes,
  }));

const MAX_RANGE_MS = 31 * 24 * 60 * 60 * 1000;

export const scheduleQuerySchema = z
  .object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
  })
  .refine((v) => new Date(v.to) > new Date(v.from), {
    message: "must be after from",
    path: ["to"],
  })
  .refine((v) => new Date(v.to).getTime() - new Date(v.from).getTime() <= MAX_RANGE_MS, {
    message: "range cannot be longer than 31 days",
    path: ["to"],
  })
  .transform((v) => ({ from: new Date(v.from), to: new Date(v.to) }));

export const appointmentIdSchema = z.string().uuid("Invalid appointment id");

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type ScheduleQuery = z.infer<typeof scheduleQuerySchema>;