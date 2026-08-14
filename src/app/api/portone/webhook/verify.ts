import crypto from 'crypto';

interface VerifySignatureParams {
  webhookId: string | null;
  webhookTimestamp: string | null;
  webhookSignature: string | null;
  rawBody: string;
  webhookSecret: string | undefined;
  toleranceSeconds?: number;
}

interface VerificationResult {
  valid: boolean;
  error?: string;
  status?: number;
}

/**
 * PortOne V2 Webhook (Svix compatible) signature verification.
 * Secret format: whsec_<base64>
 * Signed content: `${webhook-id}.${webhook-timestamp}.${rawBody}`
 */
export function verifyPortOneWebhookSignature({
  webhookId,
  webhookTimestamp,
  webhookSignature,
  rawBody,
  webhookSecret,
  toleranceSeconds = 300, // 5 minutes tolerance
}: VerifySignatureParams): VerificationResult {
  if (!webhookSecret) {
    return {
      valid: false,
      error: 'PORTONE_WEBHOOK_SECRET is not configured on the server',
      status: 500,
    };
  }

  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    return {
      valid: false,
      error: 'Missing required webhook signature headers (webhook-id, webhook-timestamp, webhook-signature)',
      status: 401,
    };
  }

  const timestampNum = Number(webhookTimestamp);
  if (isNaN(timestampNum)) {
    return {
      valid: false,
      error: 'Invalid webhook-timestamp header',
      status: 400,
    };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestampNum) > toleranceSeconds) {
    return {
      valid: false,
      error: 'Webhook timestamp expired or out of tolerance',
      status: 400,
    };
  }

  // Remove 'whsec_' prefix if present and decode base64
  const cleanSecret = webhookSecret.startsWith('whsec_')
    ? webhookSecret.slice(6)
    : webhookSecret;

  let secretKey: Buffer;
  try {
    secretKey = Buffer.from(cleanSecret, 'base64');
  } catch {
    return {
      valid: false,
      error: 'Invalid webhook secret format (must be base64)',
      status: 500,
    };
  }

  const toSign = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expectedSignature = crypto
    .createHmac('sha256', secretKey)
    .update(toSign)
    .digest('base64');

  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

  // webhook-signature can contain multiple space-separated signatures (e.g. "v1,sig1 v1,sig2")
  const signatures = webhookSignature.split(' ');
  let isMatched = false;

  for (const sigItem of signatures) {
    if (!sigItem.startsWith('v1,')) continue;
    const sigValue = sigItem.slice(3);
    const sigBuffer = Buffer.from(sigValue, 'utf8');

    if (
      sigBuffer.length === expectedBuffer.length &&
      crypto.timingSafeEqual(sigBuffer, expectedBuffer)
    ) {
      isMatched = true;
      break;
    }
  }

  if (!isMatched) {
    return {
      valid: false,
      error: 'Invalid webhook signature',
      status: 401,
    };
  }

  return { valid: true };
}
