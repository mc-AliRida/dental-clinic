import { describe, expect, it } from "vitest";
import { AppError, ConflictError, NotFoundError, UniqueViolationError } from "@/lib/errors";
import { HealthReportService } from "./health-report.service";
import type { HealthReportRepository } from "./health-report.repository";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const APPT = "33333333-3333-4333-8333-333333333333";
const UNKNOWN = "99999999-9999-4999-8999-999999999999";
const base = { visit_date: new Date("2030-03-01T00:00:00Z"), treatment_performed: "Filling", clinical_notes: "OK" };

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
        async addNote(reportId, text) {
            const n = { id: "n1", report_id: reportId, note_text: text, created_at: new Date() };
            reports.find((r) => r.id === reportId).report_notes.push(n);
            return n;
        },
    };
    const patients = { findById: async (id: string) => (id === PATIENT || id === OTHER ? { id } : null) };
    const appointments = { findById: async (id: string) => (id === APPT ? { id, patient_id: PATIENT } : null) };
    return { service: new HealthReportService(repo, patients, appointments), reports };
}

describe("HealthReportService", () => {
    it("creates a report without an appointment", async () => {
        const { service } = setup();
        const r = await service.create(PATIENT, { ...base, appointment_id: null });
        expect(r.patient_id).toBe(PATIENT);
    });

    it("creates a report linked to the patient's own appointment", async () => {
        const { service } = setup();
        const r = await service.create(PATIENT, { ...base, appointment_id: APPT });
        expect(r.appointment_id).toBe(APPT);
    });

    it("404 for an unknown patient", async () => {
        const { service } = setup();
        await expect(service.create(UNKNOWN, { ...base, appointment_id: null })).rejects.toBeInstanceOf(NotFoundError);
    });

    it("400 when the appointment belongs to another patient", async () => {
        const { service } = setup();
        await expect(service.create(OTHER, { ...base, appointment_id: APPT }))
            .rejects.toMatchObject({ status: 400, message: expect.stringContaining("appointmentId") });
    });

    it("400 when the appointment does not exist", async () => {
        const { service } = setup();
        await expect(service.create(PATIENT, { ...base, appointment_id: "44444444-4444-4444-8444-444444444444" }))
            .rejects.toBeInstanceOf(AppError);
    });

    it("409 for a second report on the same appointment", async () => {
        const { service } = setup();
        await service.create(PATIENT, { ...base, appointment_id: APPT });
        await expect(service.create(PATIENT, { ...base, appointment_id: APPT })).rejects.toBeInstanceOf(ConflictError);
    });

    it("409 when the database unique guard fires in a race", async () => {
        const { service } = setup({ raceOnCreate: true });
        await expect(service.create(PATIENT, { ...base, appointment_id: APPT })).rejects.toBeInstanceOf(ConflictError);
    });

    it("lists only that patient's reports and 404s an unknown patient", async () => {
        const { service } = setup();
        await service.create(PATIENT, { ...base, appointment_id: null });
        expect(await service.listForPatient(PATIENT)).toHaveLength(1);
        expect(await service.listForPatient(OTHER)).toHaveLength(0);
        await expect(service.listForPatient(UNKNOWN)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("adds a note and 404s an unknown report", async () => {
        const { service } = setup();
        const r = await service.create(PATIENT, { ...base, appointment_id: null });
        const n = await service.addNote(r.id, "Follow-up call");
        expect(n.note_text).toBe("Follow-up call");
        await expect(service.addNote("nope", "x")).rejects.toBeInstanceOf(NotFoundError);
    });
});