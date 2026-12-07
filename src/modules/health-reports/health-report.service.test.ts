import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, UniqueViolationError } from "@/lib/errors";
import { HealthReportService } from "./health-report.service";
import type { HealthReportRepository } from "./health-report.repository";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const UNKNOWN = "99999999-9999-4999-8999-999999999999";
const AUTHOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const NOW = new Date("2030-03-10T12:00:00Z"); // 14:00 on 10 March in Beirut
const ZONE = "Asia/Beirut";

const appointments: Record<string, { id: string; patient_id: string; status: string; start_time: Date }> = {
  "appt-ok": { id: "appt-ok", patient_id: PATIENT, status: "SCHEDULED", start_time: new Date("2030-03-04T10:00:00Z") },
  // 22:30 UTC is 00:30 on 5 March in Beirut: the clinic's day is the 5th.
  "appt-late": { id: "appt-late", patient_id: PATIENT, status: "SCHEDULED", start_time: new Date("2030-03-04T22:30:00Z") },
  "appt-cancelled": { id: "appt-cancelled", patient_id: PATIENT, status: "CANCELLED", start_time: new Date("2030-03-04T10:00:00Z") },
  "appt-future": { id: "appt-future", patient_id: PATIENT, status: "SCHEDULED", start_time: new Date("2030-03-20T10:00:00Z") },
};

const input = (visitDate: string, appointment_id: string | null = null) => ({
  visit_date: new Date(`${visitDate}T00:00:00Z`),
  treatment_performed: "Filling",
  clinical_notes: "OK",
  appointment_id,
});

function setup(opts: { raceOnCreate?: boolean } = {}) {
  const reports: any[] = [];
  const repo: HealthReportRepository = {
    async create(data) {
      if (opts.raceOnCreate) throw new UniqueViolationError();
      const r = { ...data, id: `r${reports.length + 1}`, created_at: new Date(), report_notes: [] };
      reports.push(r);
      return r;
    },
    async findById(id) { return reports.find((r) => r.id === id) ?? null; },
    async findByAppointmentId(a) { return reports.find((r) => r.appointment_id === a) ?? null; },
    async listByPatient(p) { return reports.filter((r) => r.patient_id === p); },
    async addNote(reportId, authorId, text) {
      const n = { id: "n1", report_id: reportId, author_id: authorId, note_text: text, created_at: new Date() };
      reports.find((r) => r.id === reportId).report_notes.push(n);
      return n;
    },
  };
  const patients = { findById: async (id: string) => (id === PATIENT || id === OTHER ? { id } : null) };
  const lookup = { findById: async (id: string) => appointments[id] ?? null };
  return { service: new HealthReportService(repo, patients, lookup, () => NOW, ZONE), reports };
}

describe("HealthReportService.create", () => {
  it("creates a report without an appointment and records the author", async () => {
    const { service } = setup();
    const r = await service.create(PATIENT, AUTHOR, input("2030-03-09"));
    expect(r.patient_id).toBe(PATIENT);
    expect(r.author_id).toBe(AUTHOR);
  });

  it("allows today's date without an appointment, but not tomorrow", async () => {
    const { service } = setup();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-10"))).resolves.toBeDefined();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-11"))).rejects.toMatchObject({
      status: 400,
      extra: { field: "visitDate" },
    });
  });

  it("creates a report linked to the patient's own appointment when the date matches", async () => {
    const { service } = setup();
    const r = await service.create(PATIENT, AUTHOR, input("2030-03-04", "appt-ok"));
    expect(r.appointment_id).toBe("appt-ok");
  });

  it("compares the visit date with the appointment day in the clinic's time zone", async () => {
    const { service } = setup();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-05", "appt-late"))).resolves.toBeDefined();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-04", "appt-late"))).rejects.toMatchObject({
      status: 400,
      extra: { field: "visitDate" },
    });
  });

  it("400 when the visit date differs from the appointment date", async () => {
    const { service } = setup();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-01", "appt-ok"))).rejects.toMatchObject({
      status: 400,
      extra: { field: "visitDate" },
    });
  });

  it("400 when the appointment is cancelled", async () => {
    const { service } = setup();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-04", "appt-cancelled"))).rejects.toMatchObject({
      status: 400,
      extra: { field: "appointmentId" },
    });
  });

  it("400 when the appointment has not happened yet", async () => {
    const { service } = setup();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-20", "appt-future"))).rejects.toMatchObject({
      status: 400,
      extra: { field: "appointmentId" },
    });
  });

  it("400 when the appointment belongs to another patient", async () => {
    const { service } = setup();
    await expect(service.create(OTHER, AUTHOR, input("2030-03-04", "appt-ok"))).rejects.toMatchObject({
      status: 400,
      extra: { field: "appointmentId" },
    });
  });

  it("400 when the appointment does not exist", async () => {
    const { service } = setup();
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-04", "nope"))).rejects.toMatchObject({ status: 400 });
  });

  it("404 for an unknown patient", async () => {
    const { service } = setup();
    await expect(service.create(UNKNOWN, AUTHOR, input("2030-03-09"))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("409 for a second report on the same appointment", async () => {
    const { service } = setup();
    await service.create(PATIENT, AUTHOR, input("2030-03-04", "appt-ok"));
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-04", "appt-ok"))).rejects.toBeInstanceOf(ConflictError);
  });

  it("409 when the database unique guard fires in a race", async () => {
    const { service } = setup({ raceOnCreate: true });
    await expect(service.create(PATIENT, AUTHOR, input("2030-03-04", "appt-ok"))).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("HealthReportService list and notes", () => {
  it("lists only that patient's reports and 404s an unknown patient", async () => {
    const { service } = setup();
    await service.create(PATIENT, AUTHOR, input("2030-03-09"));
    expect(await service.listForPatient(PATIENT)).toHaveLength(1);
    expect(await service.listForPatient(OTHER)).toHaveLength(0);
    await expect(service.listForPatient(UNKNOWN)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("adds a note that records its author, and 404s an unknown report", async () => {
    const { service } = setup();
    const r = await service.create(PATIENT, AUTHOR, input("2030-03-09"));
    const n = await service.addNote(r.id, AUTHOR, "Follow-up call");
    expect(n.note_text).toBe("Follow-up call");
    expect(n.author_id).toBe(AUTHOR);
    await expect(service.addNote("nope", AUTHOR, "x")).rejects.toBeInstanceOf(NotFoundError);
  });
});