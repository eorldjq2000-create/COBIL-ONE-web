import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import {
  selfAttendanceSchema,
  recordSelfAttendance,
  listSelfAttendanceToday,
} from '@/server/hr/w4/selfAttendance';

export const POST = hrRoute(
  defineRoute({
    method: 'POST',
    schema: selfAttendanceSchema,
    handler: recordSelfAttendance,
    successStatus: 201,
  })
);

export const GET = hrRoute(
  defineRoute({
    method: 'GET',
    readOnly: true,
    handler: listSelfAttendanceToday,
    successStatus: 200,
  })
);
