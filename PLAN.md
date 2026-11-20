---
intent: "PGR136-SIGOWNER: 모바일 결재 서명이 항상 403 SIGNATURE_FILE_FORBIDDEN 으로 막히는 것을 고친다. 클라이언트는 서명 파일 owner_id 로 로그인 사용자 id(auth uid)를 보내는데 서버 서명 검사는 회원 id(member.id)와 비교한다. 업로드 등록 라우트에서 owner_type 이 approval_signature 이면 owner_id 를 서버의 ctx.memberId 로 덮어쓴다(남의 서명 파일 위조도 함께 막힌다)"
risk: medium
base: 6d8275ba
bundle: "보안·결재 수정 단독 계약 — 같은 파일을 만지는 진행 중 계약이 없고, 교대 배정 수정은 설계가 먼저라 묶지 않았다"
owns:
  - src/app/api/v2/files/upload-intent/route.ts
  - tests/pg/pgr136_signature_owner.test.ts
  - REPORT.md
owns_source: "클로드 확인(6d8275ba, 11-20). 서명 검사 src/server/engines/approval/signature.ts:86~92 는 file_link.owner_id === ctx.memberId(회원 id) 를 요구한다. 클라이언트 src/lib/approval/uploadSignature.ts:80~81 은 owner_type approval_signature, owner_id memberId 를 보내는데 그 값은 src/hooks/approval/useMobileApproval.ts:133 의 userUid(로그인 사용자 id, src/contexts/auth/buildAppUser.ts:17)다. 회원 id 와 로그인 사용자 id 는 다른 값이다(app.member.auth_user_id, 시드 tests/pg/fixtures/seed.ts:66~70 의 userAId 와 memberAId). 라우트 src/app/api/v2/files/upload-intent/route.ts:22~30 은 ctx.input 을 그대로 createUploadIntentSession(src/server/files/intentService.ts:8) 에 넘기고, 그 함수가 file_upload_session.owner_id 에 저장(intentService.ts:46~66)하며 완료 때 src/server/files/completeService.ts:75~83 이 그 값을 file_link.owner_id 로 옮긴다. ctx.memberId 는 회원 id 다(src/server/auth/resolveIdentity.ts:43)"
tests_checked:
  - "tests/pg/pgr7_files_flow.test.ts:49 는 hr_contract 파일의 link owner_id 가 seed.userAId 그대로인지 본다 — approval_signature 가 아니므로 이번 수정 뒤에도 그대로 통과해야 한다"
  - "tests/pg/pgr35_approval_signature.test.ts:27 은 file_link 를 직접 넣어 업로드 라우트를 타지 않는다 — 그대로 통과해야 한다"
  - "업로드 라우트를 import 하는 시험: tests/pg/pgr7_files_access·edge·flow·metadata·r2·security·upload.test.ts, tests/pg/w4_c_files.test.ts, tests/pg/w4_h_public_apply.test.ts, tests/pg/w4_h_recruiting.test.ts — 전부 verify 에 넣었다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr136_signature_owner.test.ts tests/pg/pgr35_approval_signature.test.ts tests/pg/pgr7_files_access.test.ts tests/pg/pgr7_files_edge.test.ts tests/pg/pgr7_files_flow.test.ts tests/pg/pgr7_files_metadata.test.ts tests/pg/pgr7_files_r2.test.ts tests/pg/pgr7_files_security.test.ts tests/pg/pgr7_files_upload.test.ts tests/pg/w4_c_files.test.ts tests/pg/w4_h_public_apply.test.ts tests/pg/w4_h_recruiting.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR136-SIGOWNER — 서명 파일 소유자를 서버가 정한다

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 `tests/pg/pgr136_signature_owner.test.ts`

아래 내용 그대로 만든다. 먼저 이 시험만 돌려 1·2·4번이 실패하는 것을 확인한다(지금은 owner_id 가 보낸 값 그대로 저장된다).

```ts
import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import {
  makePostReq, makePutBinaryReq, createDummyPdf, fileIntentInput,
} from './fixtures/pgr7_files_fixture';
import { POST as postUploadIntent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as putUploadBinary } from '../../src/app/api/v2/files/upload/[token]/route';
import { POST as postComplete } from '../../src/app/api/v2/files/[id]/complete/route';

const INTENT_URL = 'http://localhost/api/v2/files/upload-intent';

describe('PGR136: 서명 파일 owner_id 는 서버의 회원 id 로 고정된다', () => {
  const env = useFilesTestDb();

  const signatureInput = (ownerId: string, dummy = createDummyPdf('sig')) =>
    fileIntentInput(env.seed, dummy, {
      original_name: 'signature.png',
      mime_type: 'image/png',
      owner_type: 'approval_signature',
      owner_id: ownerId,
      purpose: 'signature',
    });

  const sessionOwner = async (fileId: string) => {
    const r = await env.admin.query(
      'SELECT owner_id FROM app.file_upload_session WHERE file_object_id = $1', [fileId]);
    return r.rows[0]?.owner_id;
  };

  it('1. 로그인 사용자 id 를 보내도 회원 id 로 저장된다', async () => {
    const { seed, tokens: { tokenA } } = env;
    const res = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, signatureInput(seed.userAId)));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(await sessionOwner(body.file_id)).toBe(seed.memberAId);
  });

  it('2. 남의 id 를 보내도 요청한 회원 id 로 저장된다(위조 차단)', async () => {
    const { seed, tokens: { tokenA } } = env;
    const res = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, signatureInput(crypto.randomUUID())));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(await sessionOwner(body.file_id)).toBe(seed.memberAId);
  });

  it('3. 서명이 아닌 파일은 보낸 owner_id 를 그대로 저장한다(회귀 방지)', async () => {
    const { seed, tokens: { tokenA } } = env;
    const res = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, fileIntentInput(seed, createDummyPdf('hr'))));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(await sessionOwner(body.file_id)).toBe(seed.userAId);
  });

  it('4. 업로드·완료 뒤 file_link.owner_id 가 회원 id 다(서명 검사와 같은 값)', async () => {
    const { seed, tokens: { tokenA }, admin } = env;
    const dummy = createDummyPdf('sig-full');
    const intentRes = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, signatureInput(seed.userAId, dummy)));
    expect(intentRes.status).toBe(201);
    const intent = await intentRes.json();
    const putRes = await putUploadBinary(
      makePutBinaryReq(`http://localhost${intent.upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: intent.upload_token }) });
    expect(putRes.status).toBe(200);
    const compRes = await postComplete(
      makePostReq(`http://localhost/api/v2/files/${intent.file_id}/complete`, tokenA, seed.companyAId, {}),
      { params: Promise.resolve({ id: intent.file_id }) });
    expect(compRes.status).toBe(200);
    const link = await admin.query(
      'SELECT owner_type, owner_id, purpose FROM app.file_link WHERE file_object_id = $1', [intent.file_id]);
    expect(link.rows).toHaveLength(1);
    expect(link.rows[0].owner_type).toBe('approval_signature');
    expect(link.rows[0].owner_id).toBe(seed.memberAId);
    expect(link.rows[0].purpose).toBe('signature');
  });
});
```

### §2 서버 수정 — `src/app/api/v2/files/upload-intent/route.ts:22~30`

handler 를 아래로 바꾼다. 다른 줄(스키마·defineRoute 옵션)은 그대로 둔다.

```ts
  handler: async (ctx) => {
    // 서명 파일은 결재 서명 검사(signature.ts)가 회원 id 와 비교하므로 서버가 소유자를 정한다.
    const input = ctx.input.owner_type === 'approval_signature'
      ? { ...ctx.input, owner_id: ctx.memberId }
      : ctx.input;
    return createUploadIntentSession(
      ctx.client,
      ctx.companyId,
      ctx.branchId ?? null,
      ctx.memberId,
      input
    );
  },
```

그 뒤 §1 시험 4개가 모두 통과하는지, verify 의 나머지 시험이 그대로 통과하는지 확인한다.

### §3 커밋·보고서

- 커밋 1개: `git add src/app/api/v2/files/upload-intent/route.ts tests/pg/pgr136_signature_owner.test.ts` 후 아래 줄로 커밋한다.

git commit -m "PGR136-SIGOWNER: 서명 파일 owner_id 를 서버 회원 id 로 고정"

- `REPORT.md`: verify 출력 마지막 30줄, §1 시험을 고치기 전에 돌린 실패 결과(실패한 시험 이름), 고친 뒤 통과 결과. REPORT.md 는 커밋하지 않는다.

## 허용

- §1 새 시험 파일 만들기, §2 route.ts 의 handler 본문 교체, §3 커밋 1개와 REPORT.md 작성.

## 금지

- src/server/engines/approval/signature.ts:86 의 서명 검사 조건을 바꾸거나 완화하지 마라(검사는 맞고, 저장 값이 틀렸다).
- src/server/files/intentService.ts:8 과 src/server/files/completeService.ts:75 는 고치지 마라 — 라우트에서만 바꾼다.
- src/lib/approval/uploadSignature.ts:80 과 src/hooks/approval/useMobileApproval.ts:133 클라이언트 값은 고치지 마라(서버가 덮어쓰므로 필요 없다).
- 기존 시험 파일(tests/pg/pgr7_files_flow.test.ts:49 등) 수정·단언 삭제·skip 금지. 시험 시간 제한 변경 금지.
- owner_type 이 approval_signature 가 아닌 파일의 owner_id 를 바꾸지 마라(§1 의 3번 시험).
- `--no-verify` 금지, 백그라운드 실행 금지.
