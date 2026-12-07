import { describe, expect, it } from "vitest";
import { ConflictError, ExclusionViolationError, NotFoundError } from "@/lib/errors";
import type { AppointmentRecord, AppointmentRepository } from "./appointment.repository";
import type { CreateAppointmentInput, UpdateAppointmentInput } from "./appointment.schema";
import { AppointmentOverlapError, AppointmentService } from "./appointment.service";

const at = (time: string) => new Date(`2030-03-04T${time}:00Z`);
const NOW = new Date("2030-03-01T00:00:00Z");
const PAST = new Date("2029-01-01T10:00:00Z");

function makeAppointment(overrides: Partial<AppointmentRecord> = {}): AppointmentRecord {
  return {
    id: "a-1",
    patient_id: "p-1",
    dentist_id: "d-1",
    start_time: at("10:00"),
    end_time: at("10:30"),
    status: "SCHEDULED",
    canceled_at: null,
    patient: { first_name: "Maya", last_name: "Haddad" },
    ...overrides,
  };
}

const bookInput = (start: Date, minutes = 30): CreateAppointmentInput => ({
  patient_id: "p-1",
  start_time: start,
  duration_minutes: minutes,
});

const updateInput = (overrides: Partial<UpdateAppointmentInput> = {}): UpdateAppointmentInput => ({
  start_time: undefined,
  duration_minutes: undefined,
  ...overrides,
});

const byStart = (a: AppointmentRecord, b: AppointmentRecord) =>
  a.start_time.getTime() - b.start_time.getTime();

/** In-memory repository that applies the same rules as the database (overlap constraint, status guard on updates). */
function fakeRepo(initial: AppointmentRecord[] = []) {
  const rows = [...initial];
  const repo: AppointmentRepository = {
    async create(data) {
      const row = makeAppointment({ id: `a-${rows.length + 1}`, ...data });
      rows.push(row);
      return row;
    },
    async findById(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async findOverlapping(dentistId, start, end, excludeId) {
      return (
        rows.find(
          (r) =>
            r.dentist_id === dentistId &&
            r.status === "SCHEDULED" &&
            r.id !== excludeId &&
            r.start_time < end &&
            r.end_time > start,
        ) ?? null
      );
    },
    async reschedule(id, start, end) {
      const row = rows.find((r) => r.id === id && r.status === "SCHEDULED");
      if (!row) return null;
      row.start_time = start;
      row.end_time = end;
      return row;
    },
    async cancel(id, canceledAt) {
      const row = rows.find((r) => r.id === id && r.status === "SCHEDULED");
      if (!row) return null;
      row.status = "CANCELLED";
      row.canceled_at = canceledAt;
      return row;
    },
    async listBetween(dentistId, from, to) {
      return rows
        .filter(
          (r) =>
            r.dentist_id === dentistId &&
            r.status !== "CANCELLED" &&
            r.start_time >= from &&
            r.start_time < to,
        )
        .sort(byStart);
    },
    async listUpcomingForPatient(dentistId, patientId, from) {
      return rows
        .filter(
          (r) =>
            r.dentist_id === dentistId &&
            r.patient_id === patientId &&
            r.status === "SCHEDULED" &&
            r.start_time >= from,
        )
        .sort(byStart);
    },
  };
  return { repo, rows };
}

const patients = { findById: async (id: string) => (id === "p-1" ? { id } : null) };
const serviceFor = (repo: AppointmentRepository) =>
  new AppointmentService(repo, patients, () => NOW);

describe("AppointmentService.book", () => {
  it("books an appointment and computes the end time from the duration", async () => {
    const { repo } = fakeRepo();
    const booked = await serviceFor(repo).book("d-1", bookInput(at("10:00"), 45));
    expect(booked.end_time).toEqual(at("10:45"));
    expect(booked.dentist_id).toBe("d-1");
  });

  it("returns not found for an unknown patient", async () => {
    const { repo } = fakeRepo();
    await expect(
      serviceFor(repo).book("d-1", { ...bookInput(at("10:00")), patient_id: "missing" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a start time in the past with a 400", async () => {
    const { repo } = fakeRepo();
    await expect(serviceFor(repo).book("d-1", bookInput(PAST))).rejects.toMatchObject({
      status: 400,
      extra: { field: "startTime" },
    });
  });

  it("rejects a start time that is exactly now", async () => {
    const { repo } = fakeRepo();
    await expect(serviceFor(repo).book("d-1", bookInput(NOW))).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an overlapping time and carries the clashing appointment", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    const error = await serviceFor(repo).book("d-1", bookInput(at("10:15"))).catch((e) => e);
    expect(error).toBeInstanceOf(AppointmentOverlapError);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error.clashing.id).toBe("a-1");
  });

  it("allows back-to-back appointments", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    await expect(serviceFor(repo).book("d-1", bookInput(at("10:30")))).resolves.toBeDefined();
  });

  it("allows booking a slot freed by a cancelled appointment", async () => {
    const { repo } = fakeRepo([makeAppointment({ status: "CANCELLED", canceled_at: NOW })]);
    await expect(serviceFor(repo).book("d-1", bookInput(at("10:00")))).resolves.toBeDefined();
  });

  it("maps a database exclusion violation (a simultaneous booking) to a conflict", async () => {
    const { repo } = fakeRepo();
    const racing: AppointmentRepository = {
      ...repo,
      create: async () => {
        throw new ExclusionViolationError();
      },
    };
    await expect(serviceFor(racing).book("d-1", bookInput(at("10:00")))).rejects.toBeInstanceOf(
      AppointmentOverlapError,
    );
  });
});

describe("AppointmentService.reschedule", () => {
  it("moves the start time and keeps the duration", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    const moved = await serviceFor(repo).reschedule("d-1", "a-1", updateInput({ start_time: at("11:00") }));
    expect(moved.start_time).toEqual(at("11:00"));
    expect(moved.end_time).toEqual(at("11:30"));
  });

  it("changes the duration and keeps the start time", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    const longer = await serviceFor(repo).reschedule("d-1", "a-1", updateInput({ duration_minutes: 60 }));
    expect(longer.start_time).toEqual(at("10:00"));
    expect(longer.end_time).toEqual(at("11:00"));
  });

  it("does not treat the appointment as clashing with itself", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    await expect(
      serviceFor(repo).reschedule("d-1", "a-1", updateInput({ start_time: at("10:15") })),
    ).resolves.toBeDefined();
  });

  it("rejects a move onto another appointment", async () => {
    const { repo } = fakeRepo([
      makeAppointment(),
      makeAppointment({ id: "a-2", start_time: at("11:00"), end_time: at("11:30") }),
    ]);
    await expect(
      serviceFor(repo).reschedule("d-1", "a-2", updateInput({ start_time: at("10:15") })),
    ).rejects.toBeInstanceOf(AppointmentOverlapError);
  });

  it("rejects a move to a time in the past with a 400", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    await expect(
      serviceFor(repo).reschedule("d-1", "a-1", updateInput({ start_time: PAST })),
    ).rejects.toMatchObject({ status: 400, extra: { field: "startTime" } });
  });

  it("does not move an appointment that has already happened", async () => {
    const { repo } = fakeRepo([makeAppointment({ start_time: PAST, end_time: new Date("2029-01-01T10:30:00Z") })]);
    await expect(
      serviceFor(repo).reschedule("d-1", "a-1", updateInput({ duration_minutes: 60 })),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("only reschedules scheduled appointments", async () => {
    const { repo } = fakeRepo([makeAppointment({ status: "CANCELLED", canceled_at: NOW })]);
    await expect(
      serviceFor(repo).reschedule("d-1", "a-1", updateInput({ start_time: at("11:00") })),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("returns a conflict when the appointment was cancelled by another request in between", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    const racing: AppointmentRepository = { ...repo, reschedule: async () => null };
    await expect(
      serviceFor(racing).reschedule("d-1", "a-1", updateInput({ start_time: at("11:00") })),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("returns not found for an unknown id or another dentist's appointment", async () => {
    const { repo } = fakeRepo([makeAppointment({ dentist_id: "d-2" })]);
    const service = serviceFor(repo);
    await expect(service.reschedule("d-1", "missing", updateInput({ duration_minutes: 30 }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.reschedule("d-1", "a-1", updateInput({ duration_minutes: 30 }))).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("AppointmentService.cancel", () => {
  it("cancels a future appointment and records when", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    const cancelled = await serviceFor(repo).cancel("d-1", "a-1");
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.canceled_at).toEqual(NOW);
  });

  it("rejects an already cancelled appointment", async () => {
    const { repo } = fakeRepo([makeAppointment({ status: "CANCELLED", canceled_at: NOW })]);
    await expect(serviceFor(repo).cancel("d-1", "a-1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("rejects a completed appointment", async () => {
    const { repo } = fakeRepo([makeAppointment({ status: "COMPLETED" })]);
    await expect(serviceFor(repo).cancel("d-1", "a-1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("rejects an appointment that is already in the past", async () => {
    const { repo } = fakeRepo([makeAppointment({ start_time: PAST, end_time: new Date("2029-01-01T10:30:00Z") })]);
    await expect(serviceFor(repo).cancel("d-1", "a-1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("returns a conflict when the appointment was changed by another request in between", async () => {
    const { repo } = fakeRepo([makeAppointment()]);
    const racing: AppointmentRepository = { ...repo, cancel: async () => null };
    await expect(serviceFor(racing).cancel("d-1", "a-1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("returns not found for an unknown id", async () => {
    const { repo } = fakeRepo();
    await expect(serviceFor(repo).cancel("d-1", "missing")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("schedule and upcoming lists", () => {
  it("lists non-cancelled appointments in the range, ordered by start time", async () => {
    const { repo } = fakeRepo([
      makeAppointment({ id: "a-late", start_time: at("14:00"), end_time: at("14:30") }),
      makeAppointment({ id: "a-early" }),
      makeAppointment({ id: "a-cancelled", start_time: at("12:00"), end_time: at("12:30"), status: "CANCELLED", canceled_at: NOW }),
    ]);
    const week = await serviceFor(repo).schedule("d-1", at("00:00"), new Date("2030-03-11T00:00:00Z"));
    expect(week.map((a) => a.id)).toEqual(["a-early", "a-late"]);
  });

  it("lists only a patient's future scheduled appointments", async () => {
    const { repo } = fakeRepo([
      makeAppointment({ id: "a-future" }),
      makeAppointment({ id: "a-past", start_time: PAST, end_time: new Date("2029-01-01T10:30:00Z") }),
      makeAppointment({ id: "a-other", patient_id: "p-2" }),
    ]);
    const upcoming = await serviceFor(repo).upcomingForPatient("d-1", "p-1");
    expect(upcoming.map((a) => a.id)).toEqual(["a-future"]);
  });

  it("does not list another dentist's appointments of the same patient", async () => {
    const { repo } = fakeRepo([
      makeAppointment({ id: "mine" }),
      makeAppointment({ id: "theirs", dentist_id: "d-2", start_time: at("14:00"), end_time: at("14:30") }),
    ]);
    const upcoming = await serviceFor(repo).upcomingForPatient("d-1", "p-1");
    expect(upcoming.map((a) => a.id)).toEqual(["mine"]);
  });

  it("returns not found when the patient does not exist", async () => {
    const { repo } = fakeRepo();
    await expect(serviceFor(repo).upcomingForPatient("d-1", "missing")).rejects.toBeInstanceOf(NotFoundError);
  });
});