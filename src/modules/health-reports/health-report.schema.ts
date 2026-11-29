import { z } from "zod";

const dateOnly = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "visitDate must look like 2026-10-14")
    .refine((v) => {
        const d = new Date(`${v}T00:00:00Z`);
        return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, "visitDate is not a real date");
    
export const createHealthReportSchema = z
    .object({
        visitDate: dateOnly,
        treatmentPerformed: z.string().trim().min(1, "treatmentPerformed must not be blank"),
        clinicalNotes: z.string().trim().min(1, "clinicalNotes must not be blank"),
        appointmentId: z.string().uuid("appointmentId must be a valid id").nullish(),
    })
    .transform((v) => ({
        visit_date: new Date(`${v.visitDate}T00:00:00Z`),
        treatment_performed: v.treatmentPerformed,
        clinical_notes: v.clinicalNotes,
        appointment_id: v.appointmentId ?? null,
    }));

export const createReportNoteSchema = z.object({
    noteText: z.string().trim().min(1, "noteText must not be blank").max(5000, "noteText is too long"),
});

export const idSchema = z.string().uuid("id must be a valid id");

export type CreateHealthReportInput = z.output<typeof createHealthReportSchema>;