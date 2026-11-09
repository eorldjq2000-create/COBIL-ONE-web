import { defineRoute } from '@/server/http/defineRoute';
import {
  createSystemNotice,
  listActiveSystemNotices,
} from '@/server/operations/w4/notices';
import { CreateNoticeSchema } from '@/server/operations/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'system_notice',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const notices = await listActiveSystemNotices(client, companyId);
    return { notices };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'system_notice',
  schema: CreateNoticeSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, input } = ctx;
    const notice = await createSystemNotice(
      client,
      companyId,
      memberId || companyId,
      input
    );
    return { notice };
  },
});
