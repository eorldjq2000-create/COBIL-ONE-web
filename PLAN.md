---
intent: "C-LIC3 — C-LIC2 검수 보정 두 건. (1) 라이선스 없이(또는 만료 상태로) 로그인한 사용자는 Worker 로그인이 거절돼 티켓을 못 받는데, 코드 등록 모달은 등록 성공 뒤 티켓을 다시 받지 않아 다시 로그인하기 전까지 쓰기가 403 LICENSE_TICKET_REQUIRED 로 막힌다. (2) 라이선스 서버에 닿지 않을 때 오프라인 티켓 경로가 티켓의 device_fingerprint 를 이 PC 지문과 대조하지 않아 다른 PC 에서 복사한 티켓이 쓰기를 통과한다. 고친 뒤: 모달은 등록 성공 직후 onSuccess 전에 license_login 으로 티켓을 받고, 오프라인 티켓은 지문이 다르면 403 DEVICE_MISMATCH."
risk: high
manual: contract-v1
bundle: C-LIC2 검수 보정 묶음(모달 티켓 재발급·오프라인 지문 대조), 같은 라이선스 흐름
owns:
  - src/components/local/LicenseActivationModal.tsx
  - src/server/local/licenseClient.ts
  - src/components/local/__tests__/LicenseActivationModal.license.ui.test.tsx
  - src/server/local/__tests__/licenseOfflineDevice.test.ts
  - PLAN.md
  - REPORT_C-LIC3.md
owns_source: git ls-files src/components/local/LicenseActivationModal.tsx src/server/local/licenseClient.ts
impact_source: grep -rln -e LicenseActivationModal -e getLicenseStatus -e verifyOfflineTicketToken src
tests_checked: grep -rln -e LicenseActivationModal -e getLicenseStatus -e verifyOfflineTicketToken src/components src/server
verify: "node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit && npx vitest run src/server/local/__tests__/licenseOfflineDevice.test.ts src/server/local/__tests__/licenseClientContract.test.ts src/server/local/__tests__/localRuntime.test.ts src/server/local/__tests__/licenseWriteGuard.test.ts && npx vitest run -c vitest.ui.config.mts src/components/local/__tests__/LicenseActivationModal.license.ui.test.tsx src/components/local/__tests__/LicenseStatusBanner.ui.test.tsx src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx"
attempt: 1
open:
  - "지문 대조는 호출자가 deviceFingerprint 를 넘길 때만 한다(me/license GET·licenseWriteGuard 는 서버 지문을 넘김). 넘기지 않는 기존 호출·시험(localRuntime·licenseClientContract)은 동작이 같다. 클로드 결정."
  - "모달의 티켓 재발급은 약관 동의 없이 빈 배열로 부른다 — 동의는 온보딩 때 이미 보냈다. 실패해도 등록 성공 흐름은 그대로(requestLocalLicenseLogin 이 false 만 돌려줌). 클로드 결정."
---

# C-LIC3 — 코드 등록 뒤 티켓 재발급·오프라인 티켓 기기 대조

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — 새 파일 두 개(글자 그대로)

(1-a) 새 파일 src/server/local/__tests__/licenseOfflineDevice.test.ts
```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as jose from 'jose';
import { getLicenseStatus } from '../licenseClient';

const NOW = Date.UTC(2026, 10, 26, 0, 0, 0);

async function ticketFor(device: string): Promise<string> {
  const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
  process.env.LICENSE_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
  delete process.env.LICENSE_SERVER_URL;
  return new jose.SignJWT({
    session_version: 1,
    device_fingerprint: device,
    license_expires_at: new Date(NOW + 30 * 86_400_000).toISOString(),
    plan: 'LICENSE_3Y',
  })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject('user-1')
    .setIssuer('cobil-license-server')
    .setAudience('cobil-desktop')
    .setIssuedAt(Math.floor(NOW / 1000))
    .setExpirationTime(Math.floor(NOW / 1000) + 48 * 3600)
    .sign(privateKey);
}

describe('C-LIC3 offline ticket is bound to this PC', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv }; });
  afterEach(() => { process.env = savedEnv; });

  it('rejects an offline ticket issued for another device fingerprint', async () => {
    const ticket = await ticketFor('dev-other');
    await expect(getLicenseStatus({ ticket, deviceFingerprint: 'dev-this', nowMs: NOW }))
      .rejects.toMatchObject({ code: 'DEVICE_MISMATCH', statusCode: 403 });
  });

  it('accepts an offline ticket issued for this device fingerprint', async () => {
    const ticket = await ticketFor('dev-this');
    const res = await getLicenseStatus({ ticket, deviceFingerprint: 'dev-this', nowMs: NOW });
    expect(res).toMatchObject({ source: 'OFFLINE_TICKET', user_id: 'user-1', readOnly: false });
  });
});
```

(1-b) 새 파일 src/components/local/__tests__/LicenseActivationModal.license.ui.test.tsx
```tsx
// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import LicenseActivationModal from '@/components/local/LicenseActivationModal';

const licenseLogin = vi.hoisted(() => vi.fn<(consents: Array<{ type: string; version: string }>) => Promise<boolean>>());
vi.mock('@/lib/v2/localAuthClient', () => ({ requestLocalLicenseLogin: licenseLogin }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'KO', routeLang: 'ko', t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('C-LIC3 activation modal fetches a license ticket after a code is registered', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
    licenseLogin.mockReset();
  });
  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  async function submitCode(onSuccess: () => Promise<void>) {
    await act(async () => { render(<LicenseActivationModal isOpen onClose={() => undefined} onSuccess={onSuccess} />); });
    fireEvent.change(screen.getByLabelText('local.modal.codeLabel'), { target: { value: 'ABCD-EFGH-2345-6789' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'local.modal.submitCodeBtn' })); });
  }

  it('asks local-auth for a license ticket after ACTIVATE succeeds and before onSuccess', async () => {
    const order: string[] = [];
    licenseLogin.mockImplementation(async () => { order.push('ticket'); return true; });
    const onSuccess = vi.fn(async () => { order.push('success'); });
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await submitCode(onSuccess);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(licenseLogin).toHaveBeenCalledTimes(1);
    expect(licenseLogin).toHaveBeenCalledWith([]);
    expect(order).toEqual(['ticket', 'success']);
  });

  it('does not ask for a ticket when ACTIVATE fails', async () => {
    const onSuccess = vi.fn(async () => undefined);
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { code: 'INVALID_CODE', message: 'x' } }, 400));
    await submitCode(onSuccess);
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(licenseLogin).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
```

### 2. src/components/local/LicenseActivationModal.tsx — 두 곳(나머지 줄은 그대로, 결과 130줄)
(2-a) 8번 줄 `import { apiFetch } from '@/lib/apiClient';` 바로 아래에 한 줄 넣는다:
```ts
import { requestLocalLicenseLogin } from '@/lib/v2/localAuthClient';
```
(2-b) submitLicenseCode 안 41번 줄 `      toast.success(t('local.modal.codeSuccess'));` 바로 아래에 한 줄 넣는다(그 아래 `      setCode('');`·`      await onSuccess();` 는 그대로):
```ts
      await requestLocalLicenseLogin([]);
```

### 3. src/server/local/licenseClient.ts — getLicenseStatus 안 한 줄 넣기(결과 197줄)
159번 줄 `  const claims = await verifyOfflineTicketToken(params.ticket, nowMs);` 바로 아래에 한 줄 넣는다(그 아래 `  const licExpMs = Date.parse(claims.license_expires_at);` 는 그대로):
```ts
  if (params.deviceFingerprint && claims.device_fingerprint !== params.deviceFingerprint) throw new LicenseClientError('DEVICE_MISMATCH', 403, '이 PC 에서 발급된 라이선스 티켓이 아닙니다');
```

### 4. verify 를 포그라운드로 한 번 돌려 exit 0 확인 후 보고서·커밋
- verify(프론트매터 그대로)를 포그라운드로 돌린다. 실패하면 이 계약의 코드 조각과 글자가 다른 곳을 고친다(시험은 바꾸지 않는다).
- 레인 최상위에 보고서 파일 REPORT_C-LIC3.md 를 쓴다: 바꾼 파일 목록, verify 마지막 20줄, 각 파일 `wc -l` 줄 수(모두 198 이하).
- git add src/components/local/LicenseActivationModal.tsx src/server/local/licenseClient.ts src/components/local/__tests__/LicenseActivationModal.license.ui.test.tsx src/server/local/__tests__/licenseOfflineDevice.test.ts REPORT_C-LIC3.md

git commit -m "C-LIC3: re-issue license ticket after code activation, bind offline ticket to this PC"

## 허용
- 위 코드 조각을 글자 그대로 넣는 것, 2·3번의 줄 넣기.
- 커밋 메시지 줄: git commit -m "C-LIC3: re-issue license ticket after code activation, bind offline ticket to this PC"

## 금지
- owns 밖 수정 금지: src/lib/v2/localAuthClient.ts, src/server/local/licenseSession.ts, src/server/local/licenseWriteGuard.ts, src/app/api/v2/me/license/route.ts, src/app/api/v2/local-auth/route.ts, src/locales/*.json, src/server/outbound/**, package.json, vitest.config.mts, vitest.ui.config.mts.
- 쓰는 쪽 파일은 그대로 둔다(내보내는 이름·모양이 바뀌지 않으므로 고칠 것 없음): src/components/local/LicenseStatusBanner.tsx(모달·getLicenseStatus 응답 사용), src/app/api/v2/me/license/route.ts(getLicenseStatus 사용), src/server/local/licenseWriteGuard.ts(getLicenseStatus 사용) — 수정 금지.
- 기존 시험 파일은 손대지 않는다: src/components/local/__tests__/LicenseStatusBanner.ui.test.tsx, src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx, src/server/local/__tests__/licenseClientContract.test.ts, src/server/local/__tests__/localRuntime.test.ts, src/server/local/__tests__/licenseWriteGuard.test.ts — 시험 이름·단언 삭제·완화·skip 금지.
- 지문 대조를 항상 통과시키거나(조건을 false 로) 시험일 때만 건너뛰는 분기(`process.env.VITEST`·스택 검사) 금지. src/server/local/licenseClient.ts:145 `if (code === 'SESSION_KICKED_BY_NEW_DEVICE')` 줄과 온라인 4xx 거부 줄 삭제·이동 금지.
- 모달의 실패 처리 src/components/local/LicenseActivationModal.tsx:37 `if (!res.ok) {` 블록 삭제·이동 금지.
- 새 시험 2개 파일의 시험 이름·단언 삭제·완화·skip 금지.
- 티켓·비밀값을 코드에 하드코딩 금지, console.log 로 티켓·토큰 출력 금지.
- 한글은 파일 편집 도구로 쓴다(셸 echo 금지), BOM 없이. 각 파일 198줄 이하.
- 하네스·시험은 포그라운드로만, push 금지.
