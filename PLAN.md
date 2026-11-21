---
intent: "PGR166-LVFS1: 옛 Firestore 휴가 쓰기 입구 4곳(본인 신청 /api/hr/leave, 조정 /api/hr/leave/adjust, 연차 방식 저장 /api/hr/leave-policy, 옛 결재 /api/approval/approve 의 휴가신청서·LeaveRequests)이 새로 쓰지 않게 410 LEAVE_MOVED_TO_PG 로 막고 새 PG 경로를 moved_to 로 알려 준다. 미리보기·인증·권한 검사·읽기는 그대로 둔다(이관 전 기록 대조용). 완성점검 H4"
risk: medium
base: "1bb91302"
owns:
  - src/lib/hr/leaveMoved.ts
  - src/app/api/hr/leave/route.ts
  - src/app/api/hr/leave/route.test.ts
  - src/app/api/hr/leave/adjust/route.ts
  - src/app/api/hr/leave/adjust/route.test.ts
  - src/app/api/hr/leave-policy/route.ts
  - src/app/api/hr/leave-policy/route.test.ts
  - src/app/api/hr/hrWriteSplit.routes.test.ts
  - src/app/api/approval/approve/route.ts
  - src/app/api/approval/approve/route.leavepg.test.ts
  - REPORT_PGR166-LVFS1.md
owns_source: "클로드 확인(레인 lane/pgr166-lvfs, 기준 1bb91302, 11-21). 화면 호출부 0건(grep '/api/hr/leave' src 비시험 = JoinDateField.tsx:61 의 balance GET 하나뿐 — 이 계약은 GET 을 안 건드린다. '/api/hr/leave-policy' 비시험 호출 0건. '/api/approval/approve' 비시험 호출 0건 — 결재 화면은 approvalActions.ts:119 /api/v2/engines/approval/submit 를 쓴다). 새 PG 경로: 본인 신청 src/app/api/v2/hr/me/leave-requests/route.ts:55 POST, 조정 src/app/api/v2/hr/leave-adjustments/route.ts, 연차 방식 src/app/api/v2/hr/leave-accrual/settings. leave/route.ts(49줄): :3 hrService import, :22-28 prepareLeaveRequest, :30-40 dry_run 응답, :42-43 requestLeave + 200 응답. adjust/route.ts(104줄): :7 logWORMEvent import, :8 FieldValue import, :28-30 canManageHrServer 403, :41-44 본인 조정 403, :46-54 Users 읽기·타사 403, :57-61 지점 403, :63-71 adjDoc, :73-77 LeaveAdjustments add, :79-98 WORM, :100 201 응답. leave-policy/route.ts: :7 logWORMEvent import, :8 FieldValue import, :57-118 preview 분기(읽기), :120-150 Settings/HR 저장·WORM·응답. approve/route.ts: :13-15 CSRF, :17-26 인증, :28-33 body 구조분해(action, collectionName, payload 포함), :35 WITHDRAW 분기 시작, :59 CREATE 분기, :68 ALLOWED_APPROVAL_COLLECTIONS 에 LeaveRequests."
tests_checked:
  - "src/app/api/hr/leave/route.test.ts — it 4개. 1(dry_run 200)·2(prepare 실패 400)·3(401) 은 이 계약 뒤에도 그대로 통과해야 한다(dry_run 과 prepare 순서를 안 바꾼다). 4('정상 신청 시 화이트리스트 필드만 전달하여 requestLeave 1회 호출 및 200 반환', :99-144)만 §3 원문으로 바꾼다 — 저장 경로를 막는 것이 이 계약의 목적이라 성공 단언이 410 단언으로 바뀐다"
  - "src/app/api/hr/leave/adjust/route.test.ts — it 6개. 403 4개(1·2·3·4)는 그대로. '1-1. 개인 canViewHR: true -> 조정 허용 201 및 DB 쓰기 1회'(:82-94)만 §4 원문으로 바꾼다"
  - "src/app/api/hr/hrWriteSplit.routes.test.ts:105-116 '#29 leave/adjust POST' — 403 부분(:107-110) 그대로, canWriteHR 부분(:112-115) 두 단언만 §4 원문으로 바꾼다. 다른 it 는 건드리지 않는다"
  - "src/app/api/hr/leave-policy/route.test.ts — GET 3개·POST 401/400/403/400/preview 는 그대로. '정상 변경 요청 시 정책을 저장하고 WORM 감사를 기록한다'(:160-167)만 §5 원문으로 바꾼다"
  - "src/app/api/approval/approve/route.test.ts·route.withdraw.test.ts·route.errleak.test.ts·src/app/api/approval/ap1.route.test.ts — grep 'LeaveRequests|휴가' 0건. 바꾸지 않고 그대로 통과해야 한다"
verify: npx vitest run src/app/api/hr/leave/route.test.ts src/app/api/hr/leave/adjust/route.test.ts src/app/api/hr/leave-policy/route.test.ts src/app/api/hr/hrWriteSplit.routes.test.ts src/app/api/approval/approve/route.leavepg.test.ts src/app/api/approval/approve/route.test.ts src/app/api/approval/approve/route.withdraw.test.ts src/app/api/approval/approve/route.errleak.test.ts src/app/api/approval/ap1.route.test.ts src/app/api/hr/leave/balance/route.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR166-LVFS1 — 옛 Firestore 휴가 쓰기 410

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 src/app/api/approval/approve/route.leavepg.test.ts
아래 내용 그대로 만든다(이름·단언 그대로). 만든 뒤 §2~§6 전에 `npx vitest run src/app/api/approval/approve/route.leavepg.test.ts` 를 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄을 적는다(410 가드가 없어 앞 두 it 가 실패하는 것이 정상).

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createRequest: vi.fn(),
  processRequest: vi.fn(),
  withdraw: vi.fn(),
  resubmit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/approval.service', () => ({
  approvalService: { createRequest: mocks.createRequest, processRequest: mocks.processRequest },
}));
vi.mock('@/services/approval/approvalWithdraw', () => ({
  withdrawApprovalRequest: mocks.withdraw,
  resubmitApprovalRequest: mocks.resubmit,
}));

import { POST } from './route';

const post = (body: unknown) => POST(new NextRequest('http://localhost:3000/api/approval/approve', {
  method: 'POST', body: JSON.stringify(body),
}));

describe('PGR166 옛 결재 휴가는 PG 로 옮겨 410', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
  });

  it('휴가신청서 CREATE 는 410 LEAVE_MOVED_TO_PG, 서비스 호출 0회', async () => {
    const res = await post({ action: 'CREATE', payload: { doc_type: '휴가신청서', type: 'ANNUAL_DAY', start_date: '2026-12-01' } });
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe('LEAVE_MOVED_TO_PG');
    expect(body.moved_to).toBe('/api/v2/hr/me/leave-requests');
    expect(mocks.createRequest).not.toHaveBeenCalled();
  });

  it.each(['PROCESS', 'RESERVE', 'WITHDRAW', 'RESUBMIT'])('LeaveRequests 의 %s 는 410, 처리·회수·재상신 0회', async (action) => {
    const res = await post({ action, collectionName: 'LeaveRequests', approvalId: 'leave-1', approvalAction: 'APPROVED', updates: {} });
    expect(res.status).toBe(410);
    expect((await res.json()).code).toBe('LEAVE_MOVED_TO_PG');
    expect(mocks.processRequest).not.toHaveBeenCalled();
    expect(mocks.withdraw).not.toHaveBeenCalled();
    expect(mocks.resubmit).not.toHaveBeenCalled();
  });

  it('미인증이면 410 보다 401 이 먼저', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await post({ action: 'CREATE', payload: { doc_type: '휴가신청서' } });
    expect(res.status).toBe(401);
    expect(mocks.createRequest).not.toHaveBeenCalled();
  });

  it('휴가 아닌 CREATE·Approvals 처리는 그대로 서비스로 간다(회귀 없음)', async () => {
    mocks.createRequest.mockResolvedValue({ id: 'appr-1' });
    mocks.processRequest.mockResolvedValue({ status: 'APPROVED' });
    expect((await post({ action: 'CREATE', payload: { doc_type: '기안서', title: '기안' } })).status).toBe(200);
    expect(mocks.createRequest).toHaveBeenCalledTimes(1);
    expect((await post({ collectionName: 'Approvals', approvalId: 'appr-1', approvalAction: 'APPROVED' })).status).toBe(200);
    expect(mocks.processRequest).toHaveBeenCalledTimes(1);
  });
});
```

### §2 새 파일 src/lib/hr/leaveMoved.ts
아래 내용 그대로.

```ts
import { NextResponse } from 'next/server';

// 옛 Firestore 휴가 쓰기는 PG 로 옮겼다(PGR166). 미리보기·잔여·문서 보기 같은 읽기는 이관 전 기록 대조용으로 남긴다.
export const LEAVE_MOVED_CODE = 'LEAVE_MOVED_TO_PG';

export function leaveMovedResponse(movedTo: string) {
  return NextResponse.json({
    error: '휴가 기록은 새 인사 휴가 화면으로 옮겼습니다. 인사 > 휴가에서 진행해 주세요.',
    code: LEAVE_MOVED_CODE,
    moved_to: movedTo,
  }, { status: 410 });
}
```

### §3 src/app/api/hr/leave/route.ts — 본인 신청 저장만 410
1. :3 `import { hrService } from "@/services/hr.service";` 줄을 `import { leaveMovedResponse } from "@/lib/hr/leaveMoved";` 로 바꾼다.
2. :42-43 두 줄
```ts
    const result = await hrService.requestLeave(company_code, prepared.data);
    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
```
을 아래 한 줄로 바꾼다.
```ts
    return leaveMovedResponse('/api/v2/hr/me/leave-requests');
```
:22-40(prepareLeaveRequest 호출과 dry_run 응답)은 그대로 둔다.

3. src/app/api/hr/leave/route.test.ts — it '4. 정상 신청 시 화이트리스트 필드만 전달하여 requestLeave 1회 호출 및 200 반환'(:99-144) 블록 전체를 아래 블록으로 바꾼다. 위 mocks·it 1~3 은 그대로.
```ts
  it('4. 정상 신청(dry_run 아님)은 저장하지 않고 410 LEAVE_MOVED_TO_PG, requestLeave 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ uid, userData, status: 200 });
    mocks.prepareLeaveRequest.mockResolvedValue({
      dry_run: false,
      data: { uid, type: 'ANNUAL_DAY', leave_bucket: 'ANNUAL', leave_hours: 8, start_date: '2026-10-01', end_date: '2026-10-01', status: 'PENDING' },
      summary: { bucket: 'ANNUAL', leave_hours: 8, remaining_after: 80, excluded_holidays: [], holiday_check: 'COMPLETED' },
    });

    const req = new NextRequest('http://localhost:3000/api/hr/leave', {
      method: 'POST',
      body: JSON.stringify({ type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-01', reason: '개인 사정' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe('LEAVE_MOVED_TO_PG');
    expect(body.moved_to).toBe('/api/v2/hr/me/leave-requests');
    expect(mocks.requestLeave).toHaveBeenCalledTimes(0);
  });
```

### §4 src/app/api/hr/leave/adjust/route.ts — 조정 저장만 410
1. :7 `import { logWORMEvent } from '@/lib/audit/wormLogger';` 와 :8 `import { FieldValue } from 'firebase-admin/firestore';` 두 줄을 지우고 그 자리에 `import { leaveMovedResponse } from '@/lib/hr/leaveMoved';` 한 줄.
2. :63 `const adjDoc = {` 부터 :100 `return NextResponse.json({ success: true, id: docRef.id }, { status: 201 });` 까지(adjDoc·add·WORM·201 응답)를 아래 두 줄로 바꾼다. :11-61(인증·권한·입력·본인·타사·지점 검사)은 그대로.
```ts
    // 권한·대상 검사는 그대로 두고 저장만 막는다. 조정은 PG /api/v2/hr/leave-adjustments 에서 한다(PGR166)
    return leaveMovedResponse('/api/v2/hr/leave-adjustments');
```
3. src/app/api/hr/leave/adjust/route.test.ts — it '1-1. 개인 canViewHR: true -> 조정 허용 201 및 DB 쓰기 1회'(:82-94) 블록 전체를 아래로 바꾼다. 다른 it·setupDb 는 그대로.
```ts
  it('1-1. 개인 canViewHR+canWriteHR: 권한 검사는 통과하지만 PG 이관으로 410, DB 쓰기·WORM 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-hr',
      userData: { company_code, role: 'staff', rank: '대리', branch: '본사', custom_permissions: { canViewHR: true, canWriteHR: true } },
    });
    const { addMock } = setupDb({ company_code, branch: '본사' });

    const res = await POST(postReq(validPayload));
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe('LEAVE_MOVED_TO_PG');
    expect(body.moved_to).toBe('/api/v2/hr/leave-adjustments');
    expect(addMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });
```
4. src/app/api/hr/hrWriteSplit.routes.test.ts — it 제목 `'#29 leave/adjust POST: canViewHR 403 & 0 write / canWriteHR 201 통과'` 를 `'#29 leave/adjust POST: canViewHR 403 & 0 write / canWriteHR 는 권한 통과 뒤 410(PG 이관) & 0 write'` 로, 그 it 안의 마지막 두 줄
```ts
    expect(resHw.status).toBe(201);
    expect(mocks.getWriteCount()).toBeGreaterThan(0);
```
을 아래 세 줄로 바꾼다(:105-116 블록 안의 것만. contracts·education·recruiting·wbs 의 같은 모양 줄은 건드리지 않는다).
```ts
    expect(resHw.status).toBe(410);
    expect((await resHw.json()).code).toBe('LEAVE_MOVED_TO_PG');
    expect(mocks.getWriteCount()).toBe(0);
```

### §5 src/app/api/hr/leave-policy/route.ts — 연차 방식 저장만 410
1. :7 `import { logWORMEvent } from '@/lib/audit/wormLogger';` 와 :8 `import { FieldValue } from 'firebase-admin/firestore';` 두 줄을 지우고 그 자리에 `import { leaveMovedResponse } from '@/lib/hr/leaveMoved';` 한 줄. (두 이름이 파일의 다른 곳에서 쓰이면 그 줄은 지우지 않고 REPORT 에 줄 번호를 적는다)
2. :120 `// preview가 아닌 경우 실제 저장 + WORM 기록` 주석부터 :150 `return NextResponse.json({ success: true, mode });` 까지를 아래 두 줄로 바꾼다. GET·인증·대표 권한·입력 검사·preview 분기(:57-118)는 그대로.
```ts
    // 저장은 PG /api/v2/hr/leave-accrual/settings 에서 한다(PGR166). preview 는 이관 전 기록 대조용 읽기라 남긴다
    return leaveMovedResponse('/api/v2/hr/leave-accrual/settings');
```
3. src/app/api/hr/leave-policy/route.test.ts — it '정상 변경 요청 시 정책을 저장하고 WORM 감사를 기록한다'(:160-167) 블록 전체를 아래로 바꾼다.
```ts
    it('정상 변경 요청은 저장하지 않고 410 LEAVE_MOVED_TO_PG, 저장·WORM 0회', async () => {
      const res = await POST(postReq({ mode: 'HIRE_DATE' }));
      expect(res.status).toBe(410);
      const json = await res.json();
      expect(json.code).toBe('LEAVE_MOVED_TO_PG');
      expect(json.moved_to).toBe('/api/v2/hr/leave-accrual/settings');
      expect(mocks.hrDocSet).toHaveBeenCalledTimes(0);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
    });
```
옛 it 가 쓰던 세션 설정(같은 describe 의 beforeEach)을 그대로 쓴다. 그 beforeEach 가 대표 세션을 넣지 않아 410 대신 401·403 이 나오면, 그 it 첫 줄에 같은 파일 위쪽에 정의된 대표 세션 상수(:60-63 `uid: 'CEO_01'` 객체의 이름)로 `mocks.verifyUser.mockResolvedValue(<그 상수>);` 한 줄만 더한다.

### §6 src/app/api/approval/approve/route.ts — 옛 결재의 휴가만 410
1. 파일 맨 위 import 묶음 마지막 줄(`import { apiError } from "@/lib/apiErrorResponse";`) 바로 아래에 `import { leaveMovedResponse } from "@/lib/hr/leaveMoved";` 한 줄.
2. body 구조분해 문장(:29-33, `expected_step_index,` 다음 `} = body;`) 바로 아래, `if (action === 'WITHDRAW') {` 바로 위에 아래 4줄. CSRF(:13-15)·인증(:17-26) 검사 뒤라 순서는 CSRF → 인증 → 410 이다.
```ts
    // 휴가 결재는 PG 휴가 신청(/api/v2/hr/me/leave-requests)과 휴가 승인 전이로 옮겼다(PGR166). 옛 LeaveRequests 에는 새로 쓰지 않는다
    if (collectionName === 'LeaveRequests' || (action === 'CREATE' && payload?.doc_type === '휴가신청서')) {
      return leaveMovedResponse('/api/v2/hr/me/leave-requests');
    }
```
그 밖의 분기·ALLOWED_APPROVAL_COLLECTIONS 는 그대로 둔다.

### §7 확인·보고·커밋
- verify(프론트매터)를 포그라운드로 한 번에 돌려 exit 0 을 확인한다.
- REPORT_PGR166-LVFS1.md 에: §1 실패 줄, 바꾼 파일별 줄 수 변화, 바꾼 it 4개의 옛 제목 → 새 제목 표, verify 각 단계 결과(시험 파일 수·시험 수).
- git add 로 owns 파일만 넣고 아래 메시지로 커밋한다.

## 허용
- §1 시험의 mock 경로가 tsc·vitest 에서 틀리면 경로만 고친다(이름·단언은 그대로).
- 지운 import 때문에 lint 가 요구하는 것만(쓰지 않게 된 다른 import 한 줄 삭제) 고친다. 지운 줄은 REPORT 에 적는다.
- git commit -m "fix(hr): PGR166 옛 Firestore 휴가 쓰기 4곳(신청·조정·연차 방식·옛 결재 휴가)을 410 LEAVE_MOVED_TO_PG 로 막고 새 PG 경로 안내, 미리보기·권한 검사·읽기는 유지"

## 보고
REPORT_PGR166-LVFS1.md(owns). 위 §7 항목만.

## 금지
- GET 라우트(src/app/api/hr/leave/balance/route.ts, leave-policy GET, src/app/api/approval/docs·doc·verify) 변경 금지.
- dry_run 미리보기(src/app/api/hr/leave/route.ts:22-40)·preview 시뮬레이션(src/app/api/hr/leave-policy/route.ts:57-118)·CSRF(src/app/api/approval/approve/route.ts:13-15)·인증·권한·입력 검사 분기 삭제·순서 변경 금지. 410 은 저장 직전에만.
- src/services/** (approvalCreation.ts·approvalProcessing*.ts·approvalWithdraw.ts·hr.service.ts·leave/*) 변경 금지 — 서비스 시험이 그대로 돈다.
- 위에 적은 it 4개 밖의 기존 시험 수정 금지. 단언 삭제·완화·skip·timeout 변경 금지. 새 시험은 §1 파일만.
- 410 대신 503·500·throw 로 막거나, PG 경로로 프록시해 대신 저장하는 변경 금지.
- 다른 세션 파일(src/server/hr/leave/{balance,requestRules,accrual,holidays}.ts, src/app/api/v2/hr/me/leave-requests/route.ts, src/server/resources/**, src/app/api/v2/r/**, src/server/http/defineRoute.ts, src/lib/holidays/koreanHolidays.ts) 변경 금지.
- 응답·로그에 err.message·스택·비밀값을 넣지 않는다.
- owns 밖 파일 수정 금지. --no-verify 금지. BOM 금지.
