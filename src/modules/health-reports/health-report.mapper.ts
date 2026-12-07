export interface NoteRecord {
  id: string;
  report_id: string;
  author_id: string;
  note_text: string;
  created_at: Date;
}

export interface ReportRecord {
  id: string;
  patient_id: string;
  appointment_id: string | null;
  author_id: string;
  visit_date: Date;
  treatment_performed: string;
  clinical_notes: string;
  created_at: Date;
  report_notes: NoteRecord[];
}

export const toNoteDto = (n: NoteRecord) => ({
  id: n.id,
  reportId: n.report_id,
  authorId: n.author_id,
  noteText: n.note_text,
  createdAt: n.created_at.toISOString(),
});

export const toReportDto = (r: ReportRecord) => ({
  id: r.id,
  patientId: r.patient_id,
  appointmentId: r.appointment_id,
  authorId: r.author_id,
  visitDate: r.visit_date.toISOString().slice(0, 10),
  treatmentPerformed: r.treatment_performed,
  clinicalNotes: r.clinical_notes,
  createdAt: r.created_at.toISOString(),
  notes: r.report_notes.map(toNoteDto),
});