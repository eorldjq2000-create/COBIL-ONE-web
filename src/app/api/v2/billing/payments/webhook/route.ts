import { verifyPortOneWebhookSignature } from '@/app/api/portone/webhook/verify';
import { portoneWebhookSchema } from '@/server/billing/payments/schemas';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { confirmPayment } from '@/server/billing/payments/confirm';
import { HttpError } from '@/server/http/errors';

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const webhookId = request.headers.get('webhook-id');
  const webhookTimestamp = request.headers.get('webhook-timestamp');
  const webhookSignature = request.headers.get('webhook-signature');

  const verifyResult = verifyPortOneWebhookSignature({
    webhookId,
    webhookTimestamp,
    webhookSignature,
    rawBody,
    webhookSecret: process.env.PORTONE_WEBHOOK_SECRET ?? '',
  });

  if (!verifyResult.valid) {
    return Response.json(
      { error: 'INVALID_SIGNATURE' },
      { status: verifyResult.status ?? 401 }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: 'INVALID_WEBHOOK_BODY' }, { status: 400 });
  }

  const parsed = portoneWebhookSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return Response.json({ error: 'INVALID_WEBHOOK_BODY' }, { status: 400 });
  }

  const paymentId = parsed.data.data.paymentId;

  try {
    const routeRes = await getPool().query(
      `SELECT target_company_id, actor_member_id
       FROM app.payment_webhook_route
       WHERE provider = $1 AND provider_payment_id = $2`,
      ['PORTONE', paymentId]
    );

    if (routeRes.rows.length === 0) {
      return Response.json({ ignored: true }, { status: 200 });
    }

    const { target_company_id, actor_member_id } = routeRes.rows[0];

    const result = await withRequest(
      { user_id: actor_member_id, companyId: target_company_id },
      (client) => confirmPayment(client, target_company_id, paymentId)
    );

    return Response.json(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      return Response.json({ error: err.code }, { status: err.status });
    }
    return Response.json({ error: 'INTERNAL' }, { status: 500 });
  }
}
