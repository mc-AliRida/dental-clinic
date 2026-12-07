import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { withRequestLog } from "@/lib/request-log";
import { healthReportService } from "@/modules/health-reports";
import { toNoteDto } from "@/modules/health-reports/health-report.mapper";
import { createReportNoteSchema, idSchema } from "@/modules/health-reports/health-report.schema";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withRequestLog<Ctx>(async (request: NextRequest, { params }) => {
  const { dentistId } = await requireAuth(request);
  const reportId = idSchema.parse((await params).id);
  const { noteText } = createReportNoteSchema.parse(await request.json());
  const note = await healthReportService.addNote(reportId, dentistId, noteText);
  return NextResponse.json(toNoteDto(note), { status: 201 });
});