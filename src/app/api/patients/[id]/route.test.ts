import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError } from "@/lib/errors";
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/modules/patients", () => ({
  patientService: { getById: vi.fn(), update: vi.fn() },
}));

import { signSession } from "@/lib/auth";
import { patientService } from "@/modules/patients";
import { GET, PATCH } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";
const context = { params: Promise.resolve({ id: ID }) };
const patient = {
  id: ID,
  first_name: "Sara",
  last_name: "Nasser",
  phone_number: "+961 71 222 333",
  email: null,
  date_of_birth: null,
  medical_alerts: "",
  created_at: new Date("2026-01-01T00:00:00Z"),
  updated_at: new Date("2026-01-01T00:00:00Z"),
};

let token: string;
beforeAll(async () => {
  vi.stubEnv("JWT_SECRET", "x".repeat(48));
  token = (await signSession("dentist-1")).token;
});
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => vi.clearAllMocks());

function request(method: string, body?: unknown, authorization?: string) {
  return new NextRequest(`http://localhost/api/patients/${ID}`, {
    method,
    headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("/api/patients/:id authentication", () => {
  it("returns 401 for GET without a token", async () => {
    const response = await GET(request("GET"), context);
    expect(response.status).toBe(401);
    expect((await response.json()).status).toBe(401);
  });

  it("returns 401 for PATCH with a bad token", async () => {
    const response = await PATCH(request("PATCH", { phoneNumber: "+961 70 555 666" }, "Bearer nope"), context);
    expect(response.status).toBe(401);
  });
});

describe("PATCH /api/patients/:id", () => {
  const auth = () => `Bearer ${token}`;

  it("returns 400 for an empty body", async () => {
    const response = await PATCH(request("PATCH", {}, auth()), context);
    expect(response.status).toBe(400);
    expect((await response.json()).message).toContain("at least one field");
  });

  it("changes one field and answers in camelCase", async () => {
    vi.mocked(patientService.update).mockResolvedValue(patient as never);
    const response = await PATCH(request("PATCH", { phoneNumber: "+961 71 222 333" }, auth()), context);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.phoneNumber).toBe("+961 71 222 333");
    expect(body.dateOfBirth).toBeNull();
    expect(patientService.update).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ phone_number: "+961 71 222 333", first_name: undefined }),
    );
  });

  it("passes null through to clear the date of birth", async () => {
    vi.mocked(patientService.update).mockResolvedValue(patient as never);
    const response = await PATCH(request("PATCH", { dateOfBirth: null }, auth()), context);
    expect(response.status).toBe(200);
    expect(patientService.update).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ date_of_birth: null }),
    );
  });
});


describe("route errors and success", () => {
  const auth = () => `Bearer ${token}`;

  it("GET returns 200 with the patient in camelCase", async () => {
    vi.mocked(patientService.getById).mockResolvedValue(patient as never);
    const response = await GET(request("GET", undefined, auth()), context);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.firstName).toBe("Sara");
    expect(body.phoneNumber).toBe("+961 71 222 333");
  });

  it("returns 404 when the service throws NotFoundError", async () => {
    vi.mocked(patientService.getById).mockRejectedValue(new NotFoundError("Patient"));
    const response = await GET(request("GET", undefined, auth()), context);
    expect(response.status).toBe(404);
    expect((await response.json()).status).toBe(404);
  });

  it("returns 409 when the service throws ConflictError", async () => {
    vi.mocked(patientService.update).mockRejectedValue(
      new ConflictError("A patient with the same name and date of birth already exists"),
    );
    const response = await PATCH(request("PATCH", { dateOfBirth: "1992-03-04" }, auth()), context);
    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain("already exists");
  });
});