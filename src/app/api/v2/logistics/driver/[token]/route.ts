import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { readDriverDispatch } from '@/server/logistics/w4/driverAction';

// 공개 인증/RLS 등록 전에는 직원 인증으로도 배송 데이터를 반환하지 않는다.
export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'dispatch_sheet', readOnly: true,
  schema: z.object({}).strict(), handler: readDriverDispatch,
});
