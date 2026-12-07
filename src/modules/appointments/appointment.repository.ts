import { ExclusionViolationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

// Repository layer: the ONLY place that talks to Prisma for appointments.

export interface AppointmentRecord {
  id: string;
  patient_id: string;
  dentist_id: string;
  start_time: Date;
  end_time: Date;
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  canceled_at: Date | null;
  patient: { first_name: string; last_name: string };
}

export interface AppointmentRepository {
  create(data: {
    patient_id: string;
    dentist_id: string;
    start_time: Date;
    end_time: Date;
  }): Promise<AppointmentRecord>;
  findById(id: string): Promise<AppointmentRecord | null>;
  /** A SCHEDULED appointment of this dentist that overlaps [start, end). Back-to-back does not overlap. */
  findOverlapping(
    dentistId: string,
    start: Date,
    end: Date,
    excludeId?: string,
  ): Promise<AppointmentRecord | null>;
  /** Moves the appointment only while it is still SCHEDULED. Returns null if it was changed in the meantime. */
  reschedule(id: string, start: Date, end: Date): Promise<AppointmentRecord | null>;
  /** Cancels the appointment only while it is still SCHEDULED. Returns null if it was changed in the meantime. */
  cancel(id: string, canceledAt: Date): Promise<AppointmentRecord | null>;
  /** Non-cancelled appointments that start in [from, to), ordered by start time. */
  listBetween(dentistId: string, from: Date, to: Date): Promise<AppointmentRecord[]>;
  /** This dentist's future scheduled appointments of one patient. */
  listUpcomingForPatient(dentistId: string, patientId: string, from: Date): Promise<AppointmentRecord[]>;
}

const include = { patient: { select: { first_name: true, last_name: true } } };

/** Postgres error 23P01 (exclusion violation). Prisma can wrap it in different ways, so check every place its text can appear. */
function isOverlapViolation(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const { message, meta, cause } = error as { message?: unknown; meta?: unknown; cause?: unknown };
  let metaText = "";
  try {
    metaText = JSON.stringify(meta) ?? "";
  } catch {
    // ignore: not serializable
  }
  const causeText = String((cause as { message?: unknown } | undefined)?.message ?? "");
  return /appointments_no_overlap|23P01|exclusion constraint/i.test(
    [String(message ?? ""), metaText, causeText].join(" "),
  );
}

export const appointmentRepository: AppointmentRepository = {
  async create(data) {
    try {
      return await prisma.appointment.create({ data, include });
    } catch (error) {
      if (isOverlapViolation(error)) throw new ExclusionViolationError();
      throw error;
    }
  },

  findById(id) {
    return prisma.appointment.findUnique({ where: { id }, include });
  },

  findOverlapping(dentistId, start, end, excludeId) {
    return prisma.appointment.findFirst({
      where: {
        dentist_id: dentistId,
        status: "SCHEDULED",
        start_time: { lt: end },
        end_time: { gt: start },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      include,
      orderBy: { start_time: "asc" },
    });
  },

  async reschedule(id, start, end) {
    try {
      // The status is part of the WHERE: if another request cancelled it first, nothing is updated.
      const { count } = await prisma.appointment.updateMany({
        where: { id, status: "SCHEDULED" },
        data: { start_time: start, end_time: end },
      });
      if (count === 0) return null;
    } catch (error) {
      if (isOverlapViolation(error)) throw new ExclusionViolationError();
      throw error;
    }
    return prisma.appointment.findUnique({ where: { id }, include });
  },

  async cancel(id, canceledAt) {
    const { count } = await prisma.appointment.updateMany({
      where: { id, status: "SCHEDULED" },
      data: { status: "CANCELLED", canceled_at: canceledAt },
    });
    if (count === 0) return null;
    return prisma.appointment.findUnique({ where: { id }, include });
  },

  listBetween(dentistId, from, to) {
    return prisma.appointment.findMany({
      where: { dentist_id: dentistId, status: { not: "CANCELLED" }, start_time: { gte: from, lt: to } },
      include,
      orderBy: { start_time: "asc" },
    });
  },

  listUpcomingForPatient(dentistId, patientId, from) {
    return prisma.appointment.findMany({
      where: { dentist_id: dentistId, patient_id: patientId, status: "SCHEDULED", start_time: { gte: from } },
      include,
      orderBy: { start_time: "asc" },
    });
  },
};