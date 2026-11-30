import { z } from 'zod';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { formatErrorResponse } from '@/server/http/errors';
import {
  chatLocalAi,
  getLocalAiStatus,
  importLocalModel,
  installDefaultModel,
  startLocalAi,
  stopLocalAi,
} from '@/server/local/localAiRuntime';

export const runtime = 'nodejs';

const postSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), model: z.string().max(200).optional() }).strict(),
  z.object({ action: z.literal('stop') }).strict(),
  z.object({
    action: z.literal('chat'),
    prompt: z.string().min(1).max(16000),
    systemPrompt: z.string().max(4000).optional(),
    maxTokens: z.number().int().min(16).max(2048).optional(),
  }).strict(),
  z.object({ action: z.literal('install_default_model') }).strict(),
  z.object({ action: z.literal('import_model_path'), path: z.string().min(4).max(1024) }).strict(),
]);

async function authenticate(req: Request) {
  if (process.env.COBIL_LOCAL_MODE !== 'true') {
    return { err: formatErrorResponse(404, 'NOT_FOUND', '로컬 AI API가 비활성화되어 있습니다') };
  }
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { err: formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다') };
  }
  try {
    const user = await verifyAccessToken(authHeader.slice(7).trim());
    return { user };
  } catch {
    return { err: formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다') };
  }
}

export async function GET(req: Request): Promise<Response> {
  const auth = await authenticate(req);
  if (auth.err) return auth.err;
  return Response.json(await getLocalAiStatus());
}

export async function POST(req: Request): Promise<Response> {
  const auth = await authenticate(req);
  if (auth.err) return auth.err;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return formatErrorResponse(400, 'INVALID_JSON', '올바른 JSON 요청이 아닙니다');
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '로컬 AI 요청 형식이 올바르지 않습니다');
  }

  const input = parsed.data;
  try {
    if (input.action === 'start') {
      return Response.json(await startLocalAi(input.model));
    }
    if (input.action === 'stop') {
      await stopLocalAi();
      return Response.json(await getLocalAiStatus());
    }
    if (input.action === 'install_default_model') {
      void installDefaultModel().catch(() => {});
      return Response.json(await getLocalAiStatus(), { status: 202 });
    }
    if (input.action === 'import_model_path') {
      if (auth.user.payload.aal !== 'aal2') {
        return formatErrorResponse(403, 'MFA_REQUIRED', '로컬 AI 모델 경로 가져오기에는 2차 인증(PIN)이 필요합니다');
      }
      if (/^(?:\\\\|\/\/)/.test(input.path.trim())) {
        return formatErrorResponse(400, 'INVALID_MODEL_PATH', '네트워크(UNC) 경로의 모델 파일은 가져올 수 없습니다');
      }
      const model = importLocalModel(input.path);
      return Response.json({ model, status: await getLocalAiStatus() });
    }
    const reply = await chatLocalAi({
      messages: [
        ...(input.systemPrompt ? [{ role: 'system' as const, content: input.systemPrompt }] : []),
        { role: 'user' as const, content: input.prompt },
      ],
      maxTokens: input.maxTokens,
    });
    return Response.json({ reply });
  } catch (err) {
    const msg = (err as Error).message || '로컬 AI 처리에 실패했습니다';
    if (msg === 'LOCAL_AI_OFF') {
      return formatErrorResponse(409, 'LOCAL_AI_OFF', '로컬 AI가 꺼져 있습니다. 설정 > 로컬 AI (오프라인)에서 켜 주세요.');
    }
    return formatErrorResponse(400, 'LOCAL_AI_ERROR', msg);
  }
}
