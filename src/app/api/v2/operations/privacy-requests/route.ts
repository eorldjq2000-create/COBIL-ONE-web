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
    return {
      privacy_requests: requests.map((r: any) => {
        const requestNo = `PR-${String(r.id).slice(0, 8).toUpperCase()}`;
        return {
          ...r,
          type: r.request_type,
          request_no: requestNo,
          subject_ref: requestNo,
        };
      }),
    };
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
    const requestNo = `PR-${String(request.id).slice(0, 8).toUpperCase()}`;
    return {
      privacy_request: {
        ...request,
        type: request.request_type,
        request_no: requestNo,
        subject_ref: requestNo,
      },
    };
  },
});
