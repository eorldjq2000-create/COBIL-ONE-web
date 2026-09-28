import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getCodefConfig, isCodefCardEnabledFor, isKillSwitchActive } from '@/lib/codef/codefConfig';
import { codefRequest, rsaEncrypt, CodefError, mapCodefError, SUPPORTED_CARD_ORGANIZATIONS } from '@/lib/codef/codefClient';
import { getConnectionDoc, getConnectionDocRef, saveConnectionAccount, removeConnectionAccount, decryptConnectedId, validateDataKey } from '@/lib/codef/codefConnectionStore';
import { checkRateLimit } from '@/lib/rateLimit';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { toKstDateString } from '@/lib/kst';
import { CodefConsentSchema, CODEF_CONSENT_VERSION } from '@/lib/codef/codefConsent';
import { rankLevelOf } from '@/utils/permissions/viewPermissions';

function checkPerm(userData: any): boolean {
  if (!userData) return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  return rankLevelOf(userData) >= 7;
}

const USER_MSGS: Record<string, string> = {
  CARD_LOGIN_FAILED: '아이디 또는 비밀번호가 맞지 않습니다. 여러 번 틀리면 카드사 계정이 잠길 수 있습니다.',
  CARD_ACCOUNT_LOCKED: '카드사 계정이 잠겼습니다. 카드사 사이트에서 잠금을 푼 뒤 다시 연결해 주세요.',
  CARD_SITE_ACTION_REQUIRED: '카드사 사이트에서 비밀번호 재설정 또는 본인확인이 필요합니다.',
  CODEF_ENCRYPTION_ERROR: '자동 수집 설정(암호화 키)에 문제가 있습니다. 관리자에게 문의해 주세요.',
  CODEF_ENV_MISMATCH: 'CODEF 환경 설정이 일치하지 않습니다. 관리자에게 문의해 주세요.',
  CODEF_QUOTA: '오늘 조회 한도를 모두 소진했습니다.',
  SYNC_IN_PROGRESS: '이미 조회가 진행 중입니다. 잠시 후 다시 시도해 주세요.',
  CODEF_BLOCKED: 'CODEF 서비스 접근이 제한되었습니다. 관리자에게 문의해 주세요.',
  CARD_QUERY_UNSUPPORTED: '지원되지 않는 카드사이거나 v1 제외 카드사입니다.',
  RATE_LIMIT_EXCEEDED: '카드사 연결 시도 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.',
  KILL_SWITCH_ACTIVE: '점검 중에는 카드사 연결을 해제할 수 없습니다.',
  CONSENT_REQUIRED: '필수 동의가 필요합니다.',
};
const getUserMsg = (c: string) => USER_MSGS[c] || '카드사 서비스 연결이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    if (!checkPerm(auth.userData)) return NextResponse.json({ error: 'FORBIDDEN', message: '접근 권한이 없습니다.' }, { status: 403 });

    const cc = auth.userData.company_code;
    const [killSwitchOn, config, companyCardEnabled, connection] = await Promise.all([
      isKillSwitchActive(), getCodefConfig(), isCodefCardEnabledFor(cc), getConnectionDoc(cc),
    ]);
    const accounts = (connection?.accounts || []).map((a) => ({ organization: a.organization, connected_at: a.connected_at }));
    const dailyCount = connection?.daily?.date === toKstDateString() ? connection.daily.count : 0;

    return NextResponse.json({
      enabled: companyCardEnabled && !killSwitchOn,
      killSwitchOn, env: config.env, connected: accounts.length > 0, accounts,
      lastSync: connection?.last_sync || null, dailyRemaining: Math.max(0, config.dailySyncLimit - dailyCount),
      needsReconnect: Boolean(connection && connection.env !== config.env),
    });
  } catch {
    return NextResponse.json({ error: 'INTERNAL_ERROR', message: '연결 상태 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    if (!checkPerm(auth.userData)) return NextResponse.json({ error: 'FORBIDDEN', message: '접근 권한이 없습니다.' }, { status: 403 });

    const cc = auth.userData.company_code;
    let body: any;
    try { body = await req.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON', message: '잘못된 요청 본문입니다.' }, { status: 400 }); }
    if (body.company_code && body.company_code !== cc) return NextResponse.json({ error: 'FORBIDDEN', message: '회사 코드가 일치하지 않습니다.' }, { status: 403 });

    const consents = body?.consents;
    const isVersionMismatch = Boolean(consents && typeof consents === 'object' && 'version' in consents && consents.version !== CODEF_CONSENT_VERSION);
    if (isVersionMismatch) return NextResponse.json({ error: 'CONSENT_REQUIRED', message: '동의 내용이 바뀌었습니다. 다시 동의해 주세요.' }, { status: 400 });
    const parsedConsent = CodefConsentSchema.safeParse(consents);
    if (!parsedConsent.success) return NextResponse.json({ error: 'CONSENT_REQUIRED', message: '필수 동의가 필요합니다.' }, { status: 400 });

    if (await isKillSwitchActive()) return NextResponse.json({ error: 'SERVICE_UNAVAILABLE', message: '카드사 자동 수집 점검 중입니다.' }, { status: 503 });
    if (!(await isCodefCardEnabledFor(cc))) return NextResponse.json({ error: 'FORBIDDEN', message: '카드사 자동 수집이 비활성화되어 있습니다.' }, { status: 403 });

    const config = await getCodefConfig();
    if (!config.clientId || !config.clientSecret || !config.publicKey) return NextResponse.json({ error: 'SERVICE_UNAVAILABLE', message: '자동 수집 설정이 준비되지 않았습니다.' }, { status: 503 });

    validateDataKey();
    const rateResult = await checkRateLimit(`codef:connect:${cc}`, 5, 3600);
    if (!rateResult.success) return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED', message: getUserMsg('RATE_LIMIT_EXCEEDED') }, { status: 429 });

    const { organization, id, loginTypeLevel, clientTypeLevel } = body;
    let rawPassword = typeof body.password === 'string' ? body.password : '';
    if (!organization || !SUPPORTED_CARD_ORGANIZATIONS.includes(organization as any)) {
      return NextResponse.json({ error: 'CARD_QUERY_UNSUPPORTED', message: getUserMsg('CARD_QUERY_UNSUPPORTED') }, { status: 400 });
    }
    if (!id || typeof id !== 'string' || id.length < 1 || id.length > 64) return NextResponse.json({ error: 'INVALID_ID', message: '아이디를 올바르게 입력해 주세요.' }, { status: 400 });
    if (!rawPassword || rawPassword.length < 1 || rawPassword.length > 64) return NextResponse.json({ error: 'INVALID_PASSWORD', message: '비밀번호를 올바르게 입력해 주세요.' }, { status: 400 });

    const existingConn = await getConnectionDoc(cc);
    let connectedId: string | null = null;
    if (existingConn?.connected_id_enc) connectedId = decryptConnectedId(existingConn.connected_id_enc);

    const encPassword = rsaEncrypt(rawPassword, config.publicKey);
    rawPassword = ''; body.password = undefined;

    const item: Record<string, any> = { countryCode: 'KR', businessType: 'CD', clientType: 'B', organization, loginType: '1', id, password: encPassword };
    if (loginTypeLevel) item.loginTypeLevel = loginTypeLevel;
    if (clientTypeLevel) item.clientTypeLevel = clientTypeLevel;

    let transactionId: string | undefined;
    if (!connectedId) {
      const createRes = await codefRequest<{ connectedId: string; errorList?: any[] }>('/v1/account/create', { accountList: [item] }, config);
      const data = createRes.data || ({} as any);
      if (data.errorList && data.errorList.length > 0) throw mapCodefError(data.errorList[0].code, data.errorList[0].message, createRes.result?.transactionId);
      connectedId = data.connectedId; transactionId = createRes.result?.transactionId;
    } else {
      if ((existingConn?.accounts || []).some((a) => a.organization === organization)) {
        try { await codefRequest('/v1/account/delete', { connectedId, accountList: [{ countryCode: 'KR', businessType: 'CD', clientType: 'B', organization }] }, config); } catch { /* ignore */ }
      }
      const addRes = await codefRequest<{ errorList?: any[] }>('/v1/account/add', { connectedId, accountList: [item] }, config);
      const data = addRes.data || ({} as any);
      if (data.errorList && data.errorList.length > 0) throw mapCodefError(data.errorList[0].code, data.errorList[0].message, addRes.result?.transactionId);
      transactionId = addRes.result?.transactionId;
    }

    if (!connectedId) throw new CodefError('CODEF_UPSTREAM', 502, '연결 식별자 발급에 실패했습니다.');

    const consented_at = new Date().toISOString();
    await saveConnectionAccount(
      cc,
      { organization, login_type: '1', login_type_level: loginTypeLevel, client_type_level: clientTypeLevel, connected_at: consented_at, connected_by: auth.uid, consent_version: parsedConsent.data.version, consented_at, consented_by: auth.uid },
      connectedId, config.env
    );
    try {
      await logWORMEvent({
        company_code: cc, operator_uid: auth.uid, actionType: 'CREATE', targetModule: 'finance.cards.codef', targetId: organization,
        after_state: { organization, status: 'CONNECTED', transactionId, consent_version: parsedConsent.data.version },
      });
    } catch { console.error('[codef] Audit log error'); }

    return NextResponse.json({ connected: true, organization }, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof CodefError) return NextResponse.json({ error: err.code, message: getUserMsg(err.code) }, { status: err.status });
    return NextResponse.json({ error: 'CODEF_UPSTREAM', message: '카드사 연결 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    if (!checkPerm(auth.userData)) return NextResponse.json({ error: 'FORBIDDEN', message: '접근 권한이 없습니다.' }, { status: 403 });

    const cc = auth.userData.company_code;
    if (await isKillSwitchActive()) return NextResponse.json({ error: 'KILL_SWITCH_ACTIVE', message: '점검 중에는 카드사 연결을 해제할 수 없습니다.' }, { status: 409 });

    const organization = new URL(req.url).searchParams.get('organization');
    if (!organization) return NextResponse.json({ error: 'MISSING_ORGANIZATION', message: '기관 코드가 누락되었습니다.' }, { status: 400 });
    if (!SUPPORTED_CARD_ORGANIZATIONS.includes(organization as any)) return NextResponse.json({ error: 'CARD_QUERY_UNSUPPORTED', message: getUserMsg('CARD_QUERY_UNSUPPORTED') }, { status: 400 });

    validateDataKey();
    const connection = await getConnectionDoc(cc);
    if (!connection || !connection.accounts || connection.accounts.length === 0) return NextResponse.json({ error: 'NOT_FOUND', message: '연결 정보를 찾을 수 없습니다.' }, { status: 404 });
    if (!connection.accounts.some((a) => a.organization === organization)) return NextResponse.json({ error: 'NOT_FOUND', message: '해당 카드사 연결 정보를 찾을 수 없습니다.' }, { status: 404 });

    const config = await getCodefConfig();
    if (!config.clientId || !config.clientSecret) return NextResponse.json({ error: 'SERVICE_UNAVAILABLE', message: '자동 수집 설정이 준비되지 않았습니다.' }, { status: 503 });

    if (connection.connected_id_enc) {
      const connectedId = decryptConnectedId(connection.connected_id_enc);
      try {
        await codefRequest('/v1/account/delete', { connectedId, accountList: [{ countryCode: 'KR', businessType: 'CD', clientType: 'B', organization }] }, config);
      } catch {
        const ref = await getConnectionDocRef(cc);
        await ref.update({ codef_delete_pending: true });
        return NextResponse.json({ error: 'CODEF_UPSTREAM', message: '카드사 계정 해제 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 502 });
      }
    }

    await removeConnectionAccount(cc, organization);
    try {
      await logWORMEvent({
        company_code: cc, operator_uid: auth.uid, actionType: 'DELETE', targetModule: 'finance.cards.codef', targetId: organization,
        after_state: { organization, status: 'DISCONNECTED' },
      });
    } catch { console.error('[codef] Audit log error'); }

    return NextResponse.json({ success: true, organization }, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof CodefError) return NextResponse.json({ error: err.code, message: getUserMsg(err.code) }, { status: err.status });
    return NextResponse.json({ error: 'INTERNAL_ERROR', message: '연결 해제 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
