import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { z } from 'zod';
import { verifyAdminStepUpOtp } from './adminOtpGuard.js';
import type { LicenseService } from './licenseService.js';
import {
  activateSchema,
  adminSearchQuerySchema,
  batchCodesSchema,
  checkCodeSchema,
  extendLicenseSchema,
  loginSchema,
  resetDeviceSchema,
  revokeCodeSchema,
  transferSeatSchema,
  verifySchema,
} from './schemas.js';
import type { LicenseStore } from './store.js';
import { LicenseError, type SensitiveAdminAction } from './types.js';

export interface CreateLicenseHttpServerOptions {
  service: LicenseService;
  store: LicenseStore;
  trustedProxyIps?: readonly string[];
  decryptOtpSecret?: (enc: string) => string;
  now?: () => number;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    total += buf.length;
    if (total > 1024 * 1024) {
      throw new LicenseError('PAYLOAD_TOO_LARGE', 'Request body exceeds 1MB limit', 413);
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new LicenseError('INVALID_JSON', 'Malformed JSON request body', 400);
  }
}

function normalizeIp(raw: string | undefined): string {
  if (!raw) return '0.0.0.0';
  const trimmed = raw.trim();
  if (trimmed.startsWith('::ffff:')) {
    const mapped = trimmed.slice(7);
    if (isIP(mapped) === 4) return mapped;
  }
  return isIP(trimmed) ? trimmed : '0.0.0.0';
}

function getClientIp(req: IncomingMessage, trustedProxyIps: readonly string[]): string {
  const peerIp = normalizeIp(req.socket.remoteAddress);
  const trusted = new Set(trustedProxyIps.map((p) => normalizeIp(p)));
  if (trusted.has(peerIp)) {
    const cfIp = readHeader(req, 'cf-connecting-ip');
    if (cfIp && isIP(normalizeIp(cfIp))) return normalizeIp(cfIp);
  }
  return peerIp;
}

function readHeader(req: IncomingMessage, name: string): string {
  const val = req.headers[name];
  return typeof val === 'string' ? val.trim() : '';
}

export function createLicenseHttpServer(opts: CreateLicenseHttpServerOptions): Server {
  const requireStepUp = async (
    req: IncomingMessage,
    action: SensitiveAdminAction,
    targetId?: string,
  ) => {
    const operatorId = readHeader(req, 'x-operator-id');
    const otpCode = readHeader(req, 'x-admin-otp');
    if (!operatorId || !otpCode) {
      throw new LicenseError('MISSING_ADMIN_AUTH', 'Operator ID and step-up OTP are required', 401);
    }
    await verifyAdminStepUpOtp({
      store: opts.store,
      operatorId,
      action,
      otpCode,
      targetId,
      decryptSecret: opts.decryptOtpSecret,
      now: opts.now ? opts.now() : Date.now(),
    });
  };

  const trustedProxyIps = opts.trustedProxyIps ?? ['127.0.0.1', '::1'];

  return createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;
      const ip = getClientIp(req, trustedProxyIps);

      if (method === 'POST' && path === '/api/v1/auth/login') {
        const body = loginSchema.parse(await readJsonBody(req));
        return sendJson(res, 200, { ok: true, data: await opts.service.loginDevice({ ...body, ip }) });
      }
      if (method === 'POST' && path === '/api/v1/auth/verify') {
        const body = verifySchema.parse(await readJsonBody(req));
        return sendJson(res, 200, { ok: true, data: await opts.service.verifySessionToken({ ...body, ip }) });
      }
      if (method === 'POST' && path === '/api/v1/license/trial') {
        return sendJson(res, 403, {
          ok: false,
          error: {
            code: 'TRIAL_DISABLED',
            message: '14-day free trial is disabled. Activate a purchased 3-year license code.',
          },
        });
      }
      if (method === 'POST' && path === '/api/v1/license/check-code') {
        const body = checkCodeSchema.parse(await readJsonBody(req));
        return sendJson(res, 200, { ok: true, data: await opts.service.checkCode(body) });
      }
      if (method === 'POST' && path === '/api/v1/license/activate') {
        const body = activateSchema.parse(await readJsonBody(req));
        return sendJson(res, 200, { ok: true, data: await opts.service.activateCode({ ...body, ip }) });
      }
      if (method === 'POST' && path === '/api/v1/license/transfer-seat') {
        const body = transferSeatSchema.parse(await readJsonBody(req));
        return sendJson(res, 200, { ok: true, data: await opts.service.transferSeat(body) });
      }
      if (method === 'GET' && path === '/api/v1/updates/manifest') {
        const channel = url.searchParams.get('channel') ?? 'stable';
        return sendJson(res, 200, { ok: true, data: await opts.service.getLatestManifest(channel) });
      }
      if (method === 'POST' && path === '/api/v1/admin/codes/batch') {
        const body = batchCodesSchema.parse(await readJsonBody(req));
        await requireStepUp(req, 'BATCH_CODES', body.batchId);
        return sendJson(res, 201, { ok: true, data: await opts.service.createCodeBatch(body) });
      }
      if (method === 'POST' && path === '/api/v1/admin/codes/revoke') {
        const body = revokeCodeSchema.parse(await readJsonBody(req));
        await requireStepUp(req, 'REVOKE_CODE');
        return sendJson(res, 200, { ok: true, data: await opts.service.revokeUnusedCode(body) });
      }
      if (method === 'POST' && path === '/api/v1/admin/licenses/extend') {
        const body = extendLicenseSchema.parse(await readJsonBody(req));
        await requireStepUp(req, 'EXTEND_LICENSE', body.userId);
        return sendJson(res, 200, { ok: true, data: await opts.service.extendLicense(body) });
      }
      if (method === 'POST' && path === '/api/v1/admin/devices/reset') {
        const body = resetDeviceSchema.parse(await readJsonBody(req));
        await requireStepUp(req, 'RESET_DEVICE', body.userId);
        return sendJson(res, 200, { ok: true, data: await opts.service.resetDevice(body) });
      }
      if (method === 'GET' && path === '/api/v1/admin/search') {
        const operatorId = readHeader(req, 'x-operator-id');
        if (!operatorId) throw new LicenseError('MISSING_ADMIN_AUTH', 'Operator ID required', 401);
        const op = await opts.store.getOperator(operatorId);
        if (!op || op.status !== 'ACTIVE') {
          throw new LicenseError('OPERATOR_SUSPENDED', 'Active operator required', 403);
        }
        const query = adminSearchQuerySchema.parse({
          salesChannel: url.searchParams.get('salesChannel') ?? undefined,
          externalOrderId: url.searchParams.get('externalOrderId') ?? undefined,
          userId: url.searchParams.get('userId') ?? undefined,
          companyHint: url.searchParams.get('companyHint') ?? undefined,
        });
        return sendJson(res, 200, { ok: true, data: await opts.service.searchAdmin(query) });
      }

      return sendJson(res, 404, { ok: false, error: { code: 'ROUTE_NOT_FOUND', message: 'Not found' } });
    } catch (err) {
      if (err instanceof LicenseError) {
        return sendJson(res, err.statusCode, {
          ok: false,
          error: { code: err.code, message: err.message, details: err.details },
        });
      }
      if (err instanceof z.ZodError) {
        return sendJson(res, 400, {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid request payload' },
        });
      }
      return sendJson(res, 500, {
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      });
    }
  });
}
