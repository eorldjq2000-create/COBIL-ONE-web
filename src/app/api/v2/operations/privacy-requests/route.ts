import { defineRoute } from '@/server/http/defineRoute';
import {
  createPrivacyRequest,
  listPrivacyRequests,
} from '@/server/operations/w4/privacy';
import { CreatePrivacyRequestSchema } from '@/server/operations/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'privacy_request',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, req } = ctx;
    const url = new URL(req.url);
    const status = url.searchParams.get('status') || undefined;
    const requests = await listPrivacyRequests(client, companyId, status);
    return { privacy_requests: requests };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'privacy_request',
  schema: CreatePrivacyRequestSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, input } = ctx;
    const request = await createPrivacyRequest(
      client,
      companyId,
      memberId,
      input
    );
    return { privacy_request: request };
  },
});
