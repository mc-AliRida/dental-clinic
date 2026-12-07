import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { withRequestLog } from "@/lib/request-log";
import { appointmentService } from "@/modules/appointments";
import { toAppointmentDto } from "@/modules/appointments/appointment.mapper";
import { patientIdSchema } from "@/modules/patients/patient.schema";

/** GET /api/patients/:id/appointments: this dentist's upcoming, non-cancelled appointments of the patient */
export const GET = withRequestLog(
  async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const { dentistId } = await requireAuth(request);
      const id = patientIdSchema.parse((await params).id);
      const appointments = await appointmentService.upcomingForPatient(dentistId, id);
      return NextResponse.json(appointments.map(toAppointmentDto));
    } catch (error) {
      return handleError(error);
    }
  },
);