import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { withRequestLog } from "@/lib/request-log";
import { appointmentService } from "@/modules/appointments";
import { toAppointmentDto } from "@/modules/appointments/appointment.mapper";
import {
  createAppointmentSchema,
  scheduleQuerySchema,
} from "@/modules/appointments/appointment.schema";
import { overlapToConflict } from "@/modules/appointments/appointment.http";

/** GET /api/appointments?from=&to=: weekly schedule of the logged-in dentist */
export const GET = withRequestLog(async (request: NextRequest) => {
  try {
    const { dentistId } = await requireAuth(request);
    const { from, to } = scheduleQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams),
    );
    const appointments = await appointmentService.schedule(dentistId, from, to);
    return NextResponse.json(appointments.map(toAppointmentDto));
  } catch (error) {
    return handleError(overlapToConflict(error));
  }
});

/** POST /api/appointments: book an appointment */
export const POST = withRequestLog(async (request: NextRequest) => {
  try {
    const { dentistId } = await requireAuth(request);
    const input = createAppointmentSchema.parse(await request.json());
    const appointment = await appointmentService.book(dentistId, input);
    return NextResponse.json(toAppointmentDto(appointment), { status: 201 });
  } catch (error) {
    return handleError(error);
  }
});