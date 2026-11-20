---
intent: "PGR137-MEMBERID: 화면이 '나'를 판정할 때 로그인 사용자 id(appUser.uid)를 서버가 저장한 회원 id(member.id)와 비교해 늘 거짓이 되는 곳을 고친다. 증상: 기안자 본인인데 회수 버튼이 안 보임, 결재 상세 '내 차례'가 늘 거짓, 결재함 '내가 올린 문서·내 차례' 분류가 이름·직급 폴백에만 의존, 공지 작성자 본인이 수정·삭제 못 함, 발주요청 작성자가 취소 못 함. 회원 id 는 이미 appUser.member_id 로 들어 있다(src/contexts/auth/fromMeProfile.ts:16, 형식 src/contexts/auth/types.ts:41)"
risk: medium
base: c7706f73
owns:
  - src/hooks/approval-dashboard/filterUtils.ts
  - src/hooks/approval-dashboard/approvalProcessActions.ts
  - src/hooks/useApprovalDashboard.ts
  - src/components/approval/components/ApprovalDetailModal.tsx
  - src/hooks/approval/useApprovalWithdraw.ts
  - src/hooks/approval/useMobileApproval.ts
  - src/app/[lang]/board/notice/components/NoticeBoardContent.tsx
  - src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx
  - src/hooks/approval-dashboard/memberIdIdentity.test.ts
  - src/hooks/approval-dashboard/filterUtils.search.test.ts
  - src/hooks/approval/useApprovalWithdraw.test.ts
  - src/hooks/approval/useMobileApproval.test.ts
  - src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx
  - src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx
  - src/lib/v2/__tests__/idem_b4_deps.ui.test.tsx
  - REPORT.md
owns_source: "클로드 확인(c7706f73, 11-20). 서버가 저장하는 값: 결재 단계 assignee_id·기안자 requester_id 는 회원 id(서버 src/server/engines/approval/act.ts:47 requester_id 와 ctx.memberId 비교, inbox.ts:23~29 memberId 기준), 화면 매핑 src/hooks/approval-dashboard/fetchApprovalData.ts:40·46 이 그 값을 requester_uid·step.uid 로 옮긴다. 공지 author_id 는 src/app/[lang]/board/notice/NoticeModal.tsx:46 에서 scope.memberId 로 저장, 발주요청 created_by 는 서버 src/server/resources/sql.ts:75 가 ctx 회원 id 로 채운다. 화면 비교 줄: filterUtils.ts:15·16·21·28·30·34·42, approvalProcessActions.ts:60, useApprovalDashboard.ts:60, ApprovalDetailModal.tsx:49·102·122·123, useApprovalWithdraw.ts:25·29·92·95, useMobileApproval.ts:33, NoticeBoardContent.tsx:112, OrderRequestsPanel.tsx:154 — 전부 appUser.uid(로그인 사용자 id, src/contexts/auth/fromMeProfile.ts:16 uid: user.id)를 쓴다. 시험 목(appUser)은 uid 만 있고 member_id 가 없다: notice.ui.test.tsx:17, w4ApprovalDetailActions.ui.test.tsx:22·31, useApprovalWithdraw.test.ts:32, filterUtils.search.test.ts:75, idem_b4_deps.ui.test.tsx:29·57·58"
tests_checked:
  - "src/lib/approval/lineHelpers.withdraw.test.ts 는 lineHelpers 함수에 사용자 id 를 인자로 직접 넘기므로 영향 없음 — lineHelpers.ts 는 고치지 않는다"
  - "useMobileApproval.test.ts 는 classifyApprovalDocs 에 id 를 직접 넘긴다 — 훅이 appUser 를 쓰는 부분이 있으면 목에 member_id 만 더한다"
  - "tests/pg/pgr7_approval_parity.test.ts 는 서버 시험이라 화면 변경 영향 없음"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/approval-dashboard src/hooks/approval src/lib/approval && npx vitest run -c vitest.ui.config.mts src/components/approval src/app/[lang]/board/notice src/lib/v2/__tests__/idem_b4_deps.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR137-MEMBERID — '나' 판정을 회원 id 로

규칙 하나: 화면에서 "현재 사용자"를 서버 데이터(기안자·결재 단계·작성자·생성자)와 비교할 때는 `appUser.uid` 가 아니라 `appUser.member_id` 를 쓴다. member_id 가 비어 있으면(null·undefined·'') 그 비교는 언제나 거짓이어야 한다(빈 값끼리 같다고 판정 금지).

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 `src/hooks/approval-dashboard/memberIdIdentity.test.ts`

아래 내용 그대로 만들고 먼저 돌려 실패를 확인한다.

```ts
import { describe, it, expect } from 'vitest';
import type { AppUser } from '@/contexts/AuthContext';
import { computeApprovalCategories, filterSecuredDocs } from './filterUtils';
import type { ApprovalDocItem } from './types';

const me = {
  uid: 'auth-user-1', member_id: 'member-1', user_name: '나', role: 'staff', rank: '사원', company_code: 'C1',
} as unknown as AppUser;

const doc = (over: Partial<ApprovalDocItem>): ApprovalDocItem => ({
  id: 'd', title: 't', status: 'PENDING', current_step_index: 0, requester_name: '남', approval_line: [], ...over,
} as unknown as ApprovalDocItem);

describe('PGR137: 현재 사용자는 회원 id 로 판정한다', () => {
  it('내가 올린 문서는 requester_uid 가 회원 id 인 문서다', () => {
    const mine = doc({ id: 'mine', requester_uid: 'member-1' });
    const byAuthId = doc({ id: 'auth', requester_uid: 'auth-user-1' });
    const { getFilteredList } = computeApprovalCategories([mine, byAuthId], me);
    expect(getFilteredList('my_drafts').map((d) => d.id)).toEqual(['mine']);
  });

  it('결재 단계 uid 가 회원 id 인 문서는 보안 필터를 통과한다', () => {
    const step = doc({ id: 'step', requester_uid: 'member-9', approval_line: [{ uid: 'member-1', status: 'PENDING' }] as never });
    const other = doc({ id: 'other', requester_uid: 'member-9', approval_line: [{ uid: 'auth-user-1', status: 'PENDING' }] as never });
    expect(filterSecuredDocs([step, other], me).map((d) => d.id)).toEqual(['step']);
  });

  it('회원 id 가 없으면 빈 requester_uid 문서를 내 문서로 보지 않는다', () => {
    const noMember = { ...me, member_id: null } as unknown as AppUser;
    const blank = doc({ id: 'blank', requester_uid: '' });
    expect(filterSecuredDocs([blank], noMember)).toEqual([]);
    expect(computeApprovalCategories([blank], noMember).getFilteredList('my_drafts')).toEqual([]);
  });
});
```

### §2 `src/hooks/approval-dashboard/filterUtils.ts`

- `:11` `return combined.filter((doc) => {` 바로 위 줄에 아래 두 줄을 넣는다.

```ts
  const me = appUser.member_id || "";
  const isMe = (v: unknown) => me !== "" && v === me;
```

- `:15` `doc.drafter_uid === appUser.uid ||` → `isMe(doc.drafter_uid) ||`
- `:16` `doc.requester_uid === appUser.uid ||` → `isMe(doc.requester_uid) ||`
- `:21` `doc.approver_uid === appUser.uid ||` → `isMe(doc.approver_uid) ||`
- `:28` `aObj.approver_uid === appUser.uid ||` → `isMe(aObj.approver_uid) ||`
- `:30` `aObj.uid === appUser.uid` → `isMe(aObj.uid)`
- `:34` `return stepUids(a).includes(appUser.uid);` → `return stepUids(a).some(isMe);`
- `:42` `const myUid = appUser?.uid || "";` → `const myUid = appUser?.member_id || "";`
- `:79` `const myDrafts = allDocs.filter((d) => d.requester_uid === myUid);` → `const myDrafts = myUid ? allDocs.filter((d) => d.requester_uid === myUid) : [];`
- `:48`·`:60`·`:71` 의 `d.requester_uid === myUid` 와 `:99`·`:103` 은 그대로 둔다(myUid 가 회원 id 로 바뀌면 맞게 동작한다).

### §3 단일 비교 줄 — 각 줄을 아래처럼 바꾼다

- `src/hooks/approval-dashboard/approvalProcessActions.ts:60`
  `const isMyTurn = currentStep?.uid === appUser.uid;` → `const isMyTurn = Boolean(appUser.member_id) && currentStep?.uid === appUser.member_id;`
- `src/hooks/useApprovalDashboard.ts:60`
  `{ userUid: appUser.uid, userName: appUser.user_name }` → `{ userUid: appUser.member_id || undefined, userName: appUser.user_name }`
- `src/components/approval/components/ApprovalDetailModal.tsx`
  - `:48` 위에 한 줄 추가: `const myMemberId = appUser?.member_id || null;`
  - `:49` `const isMyTurn = currentStepUid === appUser?.uid;` → `const isMyTurn = myMemberId !== null && currentStepUid === myMemberId;`
  - `:102`·`:122` 의 `selectedDoc.requester_uid === appUser?.uid` → `selectedDoc.requester_uid === myMemberId`
  - `:123` 의 `step.uid === appUser?.uid` → `step.uid === myMemberId`
  - `:77`·`:83` 의 `appUser.uid`(user_uid 전송)는 그대로 둔다.
- `src/hooks/approval/useApprovalWithdraw.ts`
  - `:25` `!user?.uid` → `!user?.member_id`
  - `:29` `canWithdrawDoc(targetDoc, user.uid)` → `canWithdrawDoc(targetDoc, user.member_id)`
  - `:92` `user?.uid && canWithdrawDoc(targetDoc, user.uid)` → `user?.member_id && canWithdrawDoc(targetDoc, user.member_id)`
  - `:95` `const userUid = user?.uid;` → `const userUid = user?.member_id;`
- `src/hooks/approval/useMobileApproval.ts:33`
  `const userUid: string | undefined = appUser?.uid || undefined;` → `const userUid: string | undefined = appUser?.member_id || undefined;`
- `src/app/[lang]/board/notice/components/NoticeBoardContent.tsx:112`
  `isAuthorOrMaster={appUser?.uid === notice.author_id || appUser?.role === "master"}` → `isAuthorOrMaster={(Boolean(appUser?.member_id) && appUser?.member_id === notice.author_id) || appUser?.role === "master"}`
- `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx:154`
  `(appUser?.uid === item.created_by || isAdmin)` → `((Boolean(appUser?.member_id) && appUser?.member_id === item.created_by) || isAdmin)`

### §4 기존 시험의 appUser 목에 member_id 추가(단언은 그대로)

아래 목 객체에 `member_id` 를 **같은 객체의 uid 와 같은 값**으로 한 칸 더한다. 다른 줄·단언·기대값은 바꾸지 않는다.
- `src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx:17`
- `src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx:22`·`:31`
- `src/hooks/approval/useApprovalWithdraw.test.ts:32`
- `src/hooks/approval-dashboard/filterUtils.search.test.ts:75`
- `src/lib/v2/__tests__/idem_b4_deps.ui.test.tsx:29`·`:57`·`:58`
- `src/hooks/approval/useMobileApproval.test.ts` 에 appUser 목이 있으면 그 목에만 같은 방식으로 더한다(없으면 손대지 않는다).

### §5 커밋·보고서

- 커밋 1개(owns 안 파일만 git add) 후 아래 줄로 커밋한다.

git commit -m "PGR137-MEMBERID: 현재 사용자 판정을 회원 id 로"

- `REPORT.md`: §1 시험의 수정 전 실패 결과(실패한 시험 이름), verify 출력 마지막 30줄. 커밋하지 않는다.

## 허용

- §1 새 시험 파일, §2·§3 에 적은 줄만 교체·추가, §4 목 객체에 member_id 한 칸 추가, §5 커밋 1개와 REPORT.md.

## 금지

- src/lib/approval/lineHelpers.ts:34 의 함수 시그니처·비교 로직을 바꾸지 마라(호출부에서 넘기는 값만 바뀐다).
- 서버 파일(src/server/engines/approval/act.ts:47 등)은 고치지 마라.
- src/hooks/approval/useProxyDelegations.ts:104 와 src/components/approval/ProxyDelegationModal.tsx:24, src/components/approval/approval-form/useApprovalFormData.ts:74 는 이번에 고치지 마라(직원 id 를 회원 id 로 바꾸는 다음 계약 범위).
- 이름·직급 폴백(filterUtils.ts:17·20·27·29 의 user_name 비교)을 지우지 마라.
- 기존 시험의 단언 삭제·기대값 변경·skip 금지, 시험 시간 제한 변경 금지.
- `--no-verify` 금지, 백그라운드 실행 금지.
