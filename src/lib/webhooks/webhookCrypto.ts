import crypto from 'node:crypto';

function getMasterKey(): Buffer {
  const keyHex = process.env.WEBHOOK_SECRET_KEY;
  if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    const err = new Error('WEBHOOK_KEY_MISSING') as NodeJS.ErrnoException;
    err.code = 'WEBHOOK_KEY_MISSING';
    throw err;
  }
  return Buffer.from(keyHex, 'hex');
}

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('base64')}`;
}

export function isWebhookKeyConfigured(): boolean {
  const keyHex = process.env.WEBHOOK_SECRET_KEY;
  return Boolean(keyHex && /^[0-9a-fA-F]{64}$/.test(keyHex));
}

export function encryptWebhookSecret(secret: string): string {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${ct.toString('hex')}`;
}

export function decryptWebhookSecret(encrypted: string): string {
  const key = getMasterKey();
  const parts = encrypted.split(':');
  if (parts.length !== 3) {
    throw new Error('INVALID_CIPHERTEXT');
  }
  const iv = Buffer.from(parts[0], 'hex');
  const tag = Buffer.from(parts[1], 'hex');
  const ct = Buffer.from(parts[2], 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return pt.toString('utf8');
}

export function signWebhook(
  secret: string,
  msgId: string,
  tsSec: number,
  body: string
): string {
  const rawB64 = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
  const keyBuffer = Buffer.from(rawB64, 'base64');
  const payload = `${msgId}.${tsSec}.${body}`;
  return crypto.createHmac('sha256', keyBuffer).update(payload).digest('base64');
}

export function buildWebhookHeaders({
  secret,
  msgId,
  body,
  nowMs,
}: {
  secret: string;
  msgId: string;
  body: string;
  nowMs?: number;
}): Record<string, string> {
  const tsSec = Math.floor((nowMs ?? Date.now()) / 1000);
  const sig = signWebhook(secret, msgId, tsSec, body);
  return {
    'webhook-id': msgId,
    'webhook-timestamp': String(tsSec),
    'webhook-signature': `v1,${sig}`,
    'content-type': 'application/json',
    'user-agent': 'COBIL-ONE-Webhooks/1',
  };
}
