import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { withRequestLog } from "@/lib/request-log";
import { healthReportService } from "@/modules/health-reports";
import { toReportDto } from "@/modules/health-reports/health-report.mapper";
import { createHealthReportSchema, idSchema } from "@/modules/health-reports/health-report.schema";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withRequestLog<Ctx>(async (request: NextRequest, { params }) => {
  await requireAuth(request);
  const patientId = idSchema.parse((await params).id);
  const reports = await healthReportService.listForPatient(patientId);
  return NextResponse.json(reports.map(toReportDto));
});

export const POST = withRequestLog<Ctx>(async (request: NextRequest, { params }) => {
  const { dentistId } = await requireAuth(request);
  const patientId = idSchema.parse((await params).id);
  const input = createHealthReportSchema.parse(await request.json());
  const report = await healthReportService.create(patientId, dentistId, input);
  return NextResponse.json(toReportDto(report), { status: 201 });
});