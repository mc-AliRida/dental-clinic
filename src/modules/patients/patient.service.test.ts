import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, UniqueViolationError } from "@/lib/errors";
import type { PatientRepository } from "./patient.repository";
import type { CreatePatientInput, UpdatePatientInput } from "./patient.schema";
import { PatientService } from "./patient.service";

type Patient = NonNullable<Awaited<ReturnType<PatientRepository["findById"]>>>;

function makePatient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: "p-1",
    first_name: "Sara",
    last_name: "Nasser",
    phone_number: "+961 71 000 000",
    email: null,
    date_of_birth: new Date("1992-03-04"),
    medical_alerts: "",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-01"),
    ...overrides,
  };
}

const createInput = (overrides: Partial<CreatePatientInput> = {}): CreatePatientInput => ({
  first_name: "Sara",
  last_name: "Nasser",
  phone_number: "+961 71 000 000",
  email: null,
  date_of_birth: "1992-03-04",
  medical_alerts: "",
  ...overrides,
});

const updateInput = (overrides: Partial<UpdatePatientInput> = {}): UpdatePatientInput => ({
  first_name: undefined,
  last_name: undefined,
  phone_number: undefined,
  email: undefined,
  date_of_birth: undefined,
  medical_alerts: undefined,
  ...overrides,
});

/** In-memory repository, so the service is tested without a database. */
function fakeRepo(initial: Patient[] = []) {
  const rows = [...initial];
  const repo: PatientRepository = {
    async create(data) {
      const row = makePatient({
        id: `p-${rows.length + 1}`,
        first_name: data.first_name,
        last_name: data.last_name,
        phone_number: data.phone_number,
        email: data.email,
        date_of_birth: data.date_of_birth ? new Date(data.date_of_birth) : null,
        medical_alerts: data.medical_alerts,
      });
      rows.push(row);
      return row;
    },
    async update(id, data) {
      const row = rows.find((r) => r.id === id)!;
      if (data.first_name !== undefined) row.first_name = data.first_name;
      if (data.last_name !== undefined) row.last_name = data.last_name;
      if (data.phone_number !== undefined) row.phone_number = data.phone_number;
      if (data.email !== undefined) row.email = data.email;
      if (data.date_of_birth !== undefined) {
        row.date_of_birth = data.date_of_birth ? new Date(data.date_of_birth) : null;
      }
      if (data.medical_alerts !== undefined) row.medical_alerts = data.medical_alerts;
      return row;
    },
    async findById(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async findByIdentity(first, last, dob, excludeId) {
      return (
        rows.find(
          (r) =>
            r.id !== excludeId &&
            r.first_name.toLowerCase() === first.toLowerCase() &&
            r.last_name.toLowerCase() === last.toLowerCase() &&
            r.date_of_birth?.getTime() === dob.getTime(),
        ) ?? null
      );
    },
    async search() {
      return { items: rows, total: rows.length };
    },
  };
  return { repo, rows };
}

describe("PatientService.create", () => {
  it("creates a patient", async () => {
    const { repo } = fakeRepo();
    const created = await new PatientService(repo).create(createInput());
    expect(created.first_name).toBe("Sara");
  });

  it("rejects a duplicate name and date of birth, ignoring letter case", async () => {
    const { repo } = fakeRepo([makePatient()]);
    await expect(
      new PatientService(repo).create(createInput({ first_name: "SARA", last_name: "nasser" })),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("does not check for duplicates when there is no date of birth", async () => {
    const { repo } = fakeRepo([makePatient({ date_of_birth: null })]);
    await expect(
      new PatientService(repo).create(createInput({ date_of_birth: null })),
    ).resolves.toBeDefined();
  });

    it("maps a database unique violation (a concurrent duplicate) to a conflict", async () => {
    const { repo } = fakeRepo([makePatient()]);
    const racing: PatientRepository = {
      ...repo,
      update: async () => {
        throw new UniqueViolationError();
      },
    };
    await expect(
      new PatientService(racing).update("p-1", updateInput({ date_of_birth: "1999-09-09" })),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("PatientService.update", () => {
  it("changes one field and leaves the others alone", async () => {
    const { repo } = fakeRepo([makePatient()]);
    const updated = await new PatientService(repo).update(
      "p-1",
      updateInput({ phone_number: "+961 70 555 666" }),
    );
    expect(updated.phone_number).toBe("+961 70 555 666");
    expect(updated.first_name).toBe("Sara");
    expect(updated.date_of_birth).toEqual(new Date("1992-03-04"));
  });

  it("clears the date of birth when it is set to null", async () => {
    const { repo } = fakeRepo([makePatient()]);
    const updated = await new PatientService(repo).update("p-1", updateInput({ date_of_birth: null }));
    expect(updated.date_of_birth).toBeNull();
  });

  it("rejects a change that would duplicate another patient", async () => {
    const { repo } = fakeRepo([
      makePatient(),
      makePatient({ id: "p-2", date_of_birth: new Date("1999-09-09") }),
    ]);
    await expect(
      new PatientService(repo).update("p-2", updateInput({ date_of_birth: "1992-03-04" })),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("does not treat the patient as a duplicate of itself", async () => {
    const { repo } = fakeRepo([makePatient()]);
    await expect(
      new PatientService(repo).update("p-1", updateInput({ phone_number: "+961 70 555 666" })),
    ).resolves.toBeDefined();
  });

  it("returns not found for an unknown id", async () => {
    const { repo } = fakeRepo();
    await expect(
      new PatientService(repo).update("missing", updateInput({ phone_number: "+961 70 555 666" })),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});