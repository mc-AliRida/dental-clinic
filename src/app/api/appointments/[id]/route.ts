import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { withRequestLog } from "@/lib/request-log";
import { appointmentService } from "@/modules/appointments";
import { toAppointmentDto } from "@/modules/appointments/appointment.mapper";
import {
  appointmentIdSchema,
  updateAppointmentSchema,
} from "@/modules/appointments/appointment.schema";

/** PATCH /api/appointments/:id: reschedule (start time and/or duration) */
export const PATCH = withRequestLog(
  async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const { dentistId } = await requireAuth(request);
      const id = appointmentIdSchema.parse((await params).id);
      const input = updateAppointmentSchema.parse(await request.json());
      const appointment = await appointmentService.reschedule(dentistId, id, input);
      return NextResponse.json(toAppointmentDto(appointment));
    } catch (error) {
      return handleError(error);
    }
  },
);