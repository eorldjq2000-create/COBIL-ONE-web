import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import {
  employeeProfileSchema,
  updateEmployeeProfile,
} from '@/server/hr/employeeProfile';

export const PATCH = defineRoute({
  method: 'PATCH',
  action: 'update',
  resourceType: 'employee',
  requireMfa: true,
  schema: employeeProfileSchema,
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) {
      throw new HttpError(400, 'BAD_REQUEST', '직원 ID가 누락되었습니다');
    }
    return await updateEmployeeProfile(
      ctx.client,
      ctx.companyId,
      ctx.memberId,
      id,
      ctx.input
    );
  },
});
