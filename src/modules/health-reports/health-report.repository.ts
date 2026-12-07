import { prisma } from "@/lib/prisma"; // same import line as before
import { UniqueViolationError } from "@/lib/errors";
import type { NoteRecord, ReportRecord } from "./health-report.mapper";

export interface CreateReportData {
  patient_id: string;
  appointment_id: string | null;
  author_id: string;
  visit_date: Date;
  treatment_performed: string;
  clinical_notes: string;
}

export interface HealthReportRepository {
  create(data: CreateReportData): Promise<ReportRecord>;
  findById(id: string): Promise<{ id: string } | null>;
  findByAppointmentId(appointmentId: string): Promise<{ id: string } | null>;
  listByPatient(patientId: string): Promise<ReportRecord[]>;
  addNote(reportId: string, authorId: string, noteText: string): Promise<NoteRecord>;
}

const withNotes = { report_notes: { orderBy: { created_at: "asc" as const } } };

const isUniqueViolation = (e: unknown): boolean => {
  const code = (x: unknown) => (x as { code?: string } | null)?.code;
  return code(e) === "P2002" || code((e as { cause?: unknown } | null)?.cause) === "P2002";
};

export const healthReportRepository: HealthReportRepository = {
  async create(data) {
    try {
      return await prisma.healthReport.create({ data, include: withNotes });
    } catch (e) {
      if (isUniqueViolation(e)) throw new UniqueViolationError();
      throw e;
    }
  },
  findById: (id) => prisma.healthReport.findUnique({ where: { id }, select: { id: true } }),
  findByAppointmentId: (appointmentId) =>
    prisma.healthReport.findFirst({ where: { appointment_id: appointmentId }, select: { id: true } }),
  listByPatient: (patientId) =>
    prisma.healthReport.findMany({
      where: { patient_id: patientId },
      orderBy: [{ visit_date: "desc" }, { created_at: "desc" }],
      include: withNotes,
    }),
  addNote: (reportId, authorId, noteText) =>
    prisma.reportNote.create({ data: { report_id: reportId, author_id: authorId, note_text: noteText } }),
};