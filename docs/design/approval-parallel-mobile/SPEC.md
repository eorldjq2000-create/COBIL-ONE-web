# SPEC — 결재 병렬 합의 + 모바일 결재

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 결재 컬렉션 3종 | `Approvals`(일반·지출결의), `LeaveRequests`(휴가), `Workflow_Docs`(자동전결: `is_enterprise_auto` 이고 지출결의 아님) | `approvalCreation.ts:31-37`, `approvalProcessing.ts:10` |
| 결재선 | `approval_line[{uid,name,rank,status}]` + 포인터 `current_step_index`(Workflow_Docs 는 `stepOrder`·`current_step_order`) | `approvalProcessing.ts:247-248,187-189` |
| 처리 트랜잭션 | 문서 1건 `t.get` → 정책 `t.get` → (결재자 `t.get`) → `t.update` 1회. 모든 상태가 문서 한 개에 있음 | `approvalProcessing.ts:155-174,357,394-459` |
| 처리 가능자 | 단계 `uid`와 일치하거나 대표(master/직급 대표, 직권)만. `pendingSince` 인자는 무시됨. 기안자 본인은 403 | `approvalAuth.ts:72-78,100-108`, `approvalProcessing.ts:166-171` |
| 서명 정책 | `isSignatureRequired` — 승인마다 검사. 서명 이미지는 단계 `stamp_url`(data URL)로 문서에 저장 | `approvalProcessing.ts:13-18,182,368-370` |
| 반려·최종 승인 | 반려: 문서 `REJECTED`+카드 `claimStatus` 롤백. 마지막 단계 승인: `APPROVED`+`content_hash`+(지출결의면) 전표 | `approvalProcessing.ts:372-392,397-435` |
| 해시 | 정규화: `doc_type,title,content,amount,requester_uid,approval_line[{acted_at,status,uid}]` 키 정렬 JSON → SHA-256(문서 `status` 제외). 검증은 현재 문서로 재계산해 비교 | `approvalContentHash.ts:20-50`, `verify/route.ts:56-58` |
| 회수 | 기안자만. `hasActed` = 포인터>0 또는 어느 단계든 PENDING 아님 → 409 `ALREADY_IN_REVIEW` | `approvalWithdraw.ts:35,44-58` |
| 재상신 | 반려·회수 문서만. 단계 `status` 를 PENDING 으로 되돌리고 포인터 0 | `approvalWithdraw.ts:111-128,137-145` |
| 열람 권한 | 단계 `approverUid`/`uid` 일치면 열람 | `approvalDocVisibility.ts:42-49,92-99` |
| 목록 API | `Approvals`·`LeaveRequests` 만(PENDING 전체 + 월별), 쿼리당 1000건, 서명 포함 원문 | `docs/route.ts:98-136` |
| "내 차례" 판정 | 같은 계산이 3곳에 복사: 모달, 목록 필터, 처리 액션 | `ApprovalDetailModal.tsx:50-60`, `filterUtils.ts:25-39`, `approvalActions.ts:200-212` |
| 알림 | `sendNotification(cc,{title,message,type,link?,recipients?},tx?)` → `Users/{uid}/Notifications`. 결재는 미사용. 모바일 알림함은 구독만 하고 `link` 미사용 | `notification-trigger.service.ts:14-80`, `MobileNotificationsContent.tsx:37` |
| 모바일 서명·버튼 | 전체화면 서명 모달은 이미 있음. 푸터 승인·반려 `py-2.5 text-xs`+16px 아이콘 ≈ 36~40px(추정, 실측 아님) | `DigitalSignaturePad.tsx:131-139,190`, `ApprovalActionFooter.tsx:153-167` |

## 1. 데이터 모델 (추가 필드만, 기존 필드 불변)

병렬 단계 = `approval_line[i]` 한 원소:
```json
{ "uid":"u1", "name":"김재무 외 2명", "rank":"합의", "status":"PENDING",
  "mode":"ALL",
  "approvers":[ {"uid":"u1","name":"김재무","rank":"팀장","status":"PENDING"},
                {"uid":"u2",...}, {"uid":"u3",...} ] }
```
- 병렬 판별: `Array.isArray(step.approvers) && step.approvers.length >= 2`(`isParallelStep`). 그 외는 전부 기존 순차.
- 단계 `uid` = `approvers[0].uid`(옛 코드가 `step.uid` 를 읽어도 깨지지 않게), 단계 `status` = 집계(`PENDING|APPROVED|REJECTED|SKIPPED`), 단계 `name` = "첫 합의자 외 N명"(`approver_name` 갱신 `approvalProcessing.ts:448`·모달 `:179` 가 쓴다).
- 합의자: `{uid,name,rank,status:PENDING|APPROVED|REJECTED|SKIPPED, actedAt?, comment?, stamp_url?, actual_approver_name?, skip_reason?}`. `actedAt` 은 ISO 문자열(워크플로 경로와 같은 이름, 해시 매핑 재사용).
- 제약: 단계당 2~5명, `mode ∈ {ALL, ANY}`(기본 ALL), 상신 시 서버가 `name/rank` 를 Users 문서에서 다시 채움(클라이언트 값 무시), `status`·`actedAt`·`stamp_url` 은 상신 입력에서 제거.
- 문서 레벨 신규 필드·마이그레이션 없음.

## 2. 처리 알고리즘 — `processApprovalRequest` (Approvals 경로)

삽입 위치: 단순 결재 분기(`:262-353`) 뒤, `const currentStep = line[currentIndex]`(`:356`) 직전. 호출부 12줄 이내, 본체는 새 파일 `services/approval/approvalParallel.ts` 의 순수 함수 `applyParallelAction`.
```
step = line[currentIndex]
if !isParallelStep(step) → 기존 코드 그대로
RESERVE 는 이 단계가 병렬이면 400 PARALLEL_NOT_SUPPORTED (RESERVE 분기 findIndex 에 !isParallelStep 추가, :251)
member = step.approvers.find(uid == approverUid)
member 있고 status != PENDING → 409 ALREADY_ACTED            (인증보다 먼저, 쓰기 0)
auth = resolveApproverAuth(t,cc,approverUid, member ? approverUid : undefined, …)
        → member 없음: 대표만 통과(직권), 아니면 403 (code NOT_YOUR_TURN)
action REJECTED → member(또는 직권) status REJECTED, step REJECTED → 기존 반려 update(:373-383) + 카드 롤백
action APPROVED:
  member.status=APPROVED, actedAt=now, comment, stamp_url, actual_approver_name
  직권(member 없음) → step.status=SKIPPED, 남은 PENDING member → SKIPPED(skip_reason '대표 직권승인'), stepDone
  ALL: 전원 APPROVED 이면 stepDone, ANY: stepDone
  stepDone 아니면 → t.update({approval_line, comments:arrayUnion('합의 n/m'), updated_at}) ; 포인터·pending_since 불변
  stepDone → step.status=APPROVED(또는 SKIPPED), step.actedAt=now → 기존 진행 코드(:394-459) 합류
```
- 기존 진행 코드가 `line[currentIndex].status` 를 이미 채워 둔 단계를 그대로 받도록 `:363-366` 의 대입을 병렬일 때 건너뛴다(조건 1줄).
- ANY 에서 단계 충족 뒤 남은 합의자는 PENDING 으로 둔다(쓰기 최소). 포인터가 넘어갔으므로 처리 불가(`:161` 상태 가드 또는 `NOT_YOUR_TURN`), 화면은 "합의 충족" 표시. 서명 필수 정책은 합의자마다 적용(`:182`). 지출결의 전표·`content_hash` 는 **마지막 단계 stepDone 일 때만**, 기존 위치 그대로.
- 응답: 기존 `{success:true,status}` + 병렬이면 `stepDone`, `progress:{approved,total,mode}`.
- 알림 수집: 트랜잭션 안에서 `notices[]` 에 쌓고(`posted` 와 같은 방식 `:154`), 트랜잭션 뒤 일괄 발송(`:465` 자리).

## 3. content_hash

`approvalContentHash.ts:26-30` 의 정규화 단계 객체에 **조건부** 추가:
```
base = { acted_at, status, uid }                       // 기존 그대로
if Array.isArray(step.approvers): base.mode = step.mode ?? 'ALL';
   base.approvers = step.approvers.map({acted_at: actedAt||approved_at||acted_at, status, uid}).sort(by uid)
```
- `approvers` 없는 단계는 객체가 기존과 같아 해시 바이트 동일(`canonicalizeJson` 키 정렬 `:3-13`).
- 합의자 순서·`stamp_url`·`comment` 는 해시에 영향 없음(순서는 uid 정렬로 제거, 서명 이미지는 기존에도 제외).
- 단계 `acted_at`(완료 시각)은 stepDone 시 기록, 합의자 `actedAt` 은 1회 기록 후 불변.

## 4. 기존 데이터·화면 호환

| 대상 | 처리 |
|---|---|
| 순차 문서·완료 문서 | `approvers` 없음 → 기존 분기. 해시 동일(골든 테스트 3종) |
| 회수 | `hasActed` 에 `s.approvers?.some(a => a.status && a.status !== 'PENDING')` 추가(`approvalWithdraw.ts:45,49`). 합의자 1명이라도 처리했으면 409 |
| 재상신 | `resetLine`(`:120-128`)이 `approvers[]` 도 PENDING 으로 되돌리고 `actedAt/comment/stamp_url/actual_approver_name/skip_reason` 삭제. 빠뜨리면 재상신 문서에서 합의자가 이미 승인 상태 |
| 열람 | `canSeeApproval`·`canSeeLeave` 가 `stepUids(step)`(uid+approverUid+approvers[].uid)로 판정. 안 고치면 합의자 2~5번이 문서를 못 본다 |
| 기안자·타입 | 상신 검증이 `approvers[]` 전원 검사(`approvalCreation.ts:48-60`). `ApprovalStepItem` 에 `mode?`·`approvers?` 추가(`hooks/approval-dashboard/types.ts:58-69`) |

## 5. API·오류 코드

| 엔드포인트 | 변경 |
|---|---|
| `POST /api/approval/approve` `action:'CREATE'` | `payload.approval_line[i].approvers/mode` 허용. 검증은 아래 상신 규칙 |
| 같은 경로 `PROCESS`·`WITHDRAW` | 서버 로직만 확장(§2·§4). 요청 형식 불변. 409 만 `code` 를 내보내고 400·403 은 메시지 매칭으로 `code` 를 버리므로(`approve/route.ts:99-110`) `error.code` 가 있으면 `code` 를 포함하도록 매핑 추가 |
| `GET /api/approval/docs?month=&slim=1` | `slim=1` 이면 `approval_line[].stamp_url`·`approvers[].stamp_url`·`requester_stamp_url` 제거(`docs/route.ts:129-135,142-164`). 미지정은 기존 응답 |
| `GET /api/approval/doc?collectionName=&approvalId=` (신규) | 문서 1건 상세(서명 포함). 인증·회사 격리·`canSeeApproval/canSeeLeave`는 verify 와 같은 패턴(`verify/route.ts:9-54`). 허용 컬렉션 `Approvals`·`LeaveRequests` |

상신 규칙(병렬 단계가 하나라도 있을 때): ① 컬렉션이 `Approvals` 가 아니면(휴가·자동전결) 400 `PARALLEL_NOT_SUPPORTED` ② `checkModuleEntitlement(cc,'approval')` 거부 시 403 `MODULE_NOT_SUBSCRIBED` ③ 단계당 2~5명·mode 값·사용자 지정 결재선 안에서 uid 중복 없음·기안자 불포함·같은 회사 소속 → 위반 400 `PARALLEL_STEP_INVALID`. (지출결의의 예산 추가 결재자 `approvalCreation.ts:76-78` 는 시스템이 붙이므로 중복 검사 제외 — 기존 동작.)

| code | HTTP | 발생 |
|---|---|---|
| ALREADY_ACTED | 409 | 같은 합의자의 재처리 |
| ALREADY_IN_REVIEW | 409 | 합의자 1명이라도 처리한 뒤 회수(기존 코드 재사용) |
| NOT_YOUR_TURN | 403 | 현재 단계 합의자가 아닌 일반 사용자(대표 제외) |
| PARALLEL_NOT_SUPPORTED | 400 | 휴가·자동전결 상신에 병렬, 합의 단계 RESERVE |
| PARALLEL_STEP_INVALID | 400 | 인원·mode·중복·기안자 포함·타사 사용자 |
| MODULE_NOT_SUBSCRIBED | 403 | 결재 모듈 미구독사의 병렬 상신 |

## 6. 알림

| 이벤트 | 수신자 | 메시지·type | 발송 자리 |
|---|---|---|---|
| 상신 | 1단계 `stepUids` 전원 | `[결재 요청] {title}` INFO | `approvalCreation.ts:194` 뒤(중복 상신 `:43` 은 제외) |
| 단계 진행 | 다음 단계 전원 | 같음 | 진행 분기 `:445-458` 의 notices |
| 최종 승인 | 기안자 | `[결재 완료]` SUCCESS | `:402-416` |
| 반려 | 기안자 | `[결재 반려] {사유 요약}` WARNING | `:373-383`, `:217` |
- 실행자 본인 제외, 발송 실패는 `console.warn` 후 무시(트랜잭션 밖). 합의 진행(n/m)·회수는 발송 안 함. 대상 `Approvals`·`LeaveRequests`(`Workflow_Docs` 는 `approverUid` 가 비어 있을 수 있어 제외 `useWorkflowEngine.ts:9-17`).
- `link` = `/mobile/approval?c={collection}&id={docId}`(언어 접두어 없음). 알림 화면이 `/${lang}`+link 로 이동하도록 수정(`MobileNotificationsContent.tsx`).

## 7. 모바일 데이터·재사용

- 목록: `fetchHybridApprovalDocs`(`hooks/approval-dashboard/fetchApprovalData.ts:12`)에 `slim=1` 옵션 추가. 분류는 `lineHelpers.ts` 의 `canActOnCurrentStep`(현재 단계 구성원이면서 PENDING, 또는 대표) → "결재 대기". 서버가 거부하는 부장급 노출·24시간 대결은 **따르지 않는다**(PRD §8-3). "내 기안"=`requester_uid`, "처리 완료"=내가 단계/합의자로 PENDING 아님.
- 상세: 시트를 열 때 `GET /api/approval/doc` 1회(서명 포함). 시트 안에서 처리 뒤 목록 재조회.
- 재사용: `ApprovalActionFooter`(+`touch` prop 으로 버튼 `min-h-11`), `ApprovalStampSignSelector`, `DigitalSignaturePad`+`FullScreenSignatureModal`, `ApprovalCommentHistory`, `ApprovalIntegrityBadge`, `processApprovalDocAction`·`withdrawApprovalDocAction`(`approvalActions.ts:170,238`).
- 비재사용: `ApprovalDetailModal` 셸(포털·인쇄·인라인 판정), `WorkflowApprovalStampBox`(가짜 해시 표시 `:27,164`, 가로 스크롤 열 구조).
- 진입: `MobileErpGrid.tsx:81` 링크를 `/${lang}/mobile/approval` 로 변경. 가드는 `/approval` 과 동일(`SubscriptionGuard moduleId="approval"` + `PermissionGuard canViewApproval`, `approval/page.tsx:9-10`).

## 8. 파일 계획 (각 200줄 이내, UI와 로직 분리)

| 신규 | 책임 |
|---|---|
| `lib/approval/lineHelpers.ts` | `isParallelStep`, `stepUids`, `stepProgress`, `canActOnCurrentStep` (순수, 서버·클라 공용) |
| `services/approval/approvalParallel.ts` | `validateParallelLine`, `normalizeParallelLine`, `applyParallelAction` (순수) |
| `services/approval/approvalNotify.ts` | `buildApprovalNotices`, `sendApprovalNotices`(실패 무시) |
| `app/api/approval/doc/route.ts`, `hooks/approval/useMobileApproval.ts` | 상세 1건 / 모바일 조회·분류·처리 연결 |
| `app/[lang]/mobile/approval/page.tsx` + `components/MobileApprovalContent.tsx`, `MobileApprovalSheet.tsx`, `MobileApprovalLine.tsx` | 목록·시트·결재선 |
| `approval-form/ParallelStepControls.tsx` | 합의 묶기·모드 선택 |
| 수정 | `approvalProcessing.ts`(호출부 +12줄, 이미 477줄 → 래칫이 막으면 `Workflow_Docs` 분기 `:186-244` 를 별도 파일로 이동, 동작 불변), `approvalCreation.ts`, `approvalContentHash.ts`, `approvalWithdraw.ts`, `approvalDocVisibility.ts`, `approve/route.ts`, `docs/route.ts`, `filterUtils.ts`, `ApprovalDetailModal.tsx`, `ApprovalLineBadges.tsx`, `ApprovalActionFooter.tsx`, `useApprovalFormSubmit.ts:82-90`, `useApprovalFormData.ts`, `MobileErpGrid.tsx`, `MobileNotificationsContent.tsx` |
- 모든 문구 `t('…')`, 날짜 KST. 규칙 변경 없음: 서버 API 경유(`Approvals` 클라이언트 쓰기 없음 `firestore.rules:616-618`).

## 9. 테스트할 변형 입력 (vitest, 실패 케이스는 `t.update`·`t.set` 0회 단언)

트랜잭션 모의는 `approvalProcessing.test.ts:95-155` 방식(공유 상태 맵 + 쓰기 후 읽기 금지). 동시 케이스는 모의 `runTransaction` 이 호출을 **직렬화**(앞 호출이 끝난 뒤 갱신 상태를 읽음)해서 로직을 검증한다. 실제 경합(재시도 소진)은 에뮬레이터 확인으로 따로.
1. ALL 3명 동시 승인(`Promise.all`): 단계 완료 정확히 1회, 포인터 +1 한 번, 마지막 단계면 `content_hash` 1회. 2명만 승인한 상태에서는 포인터 불변·단계 PENDING.
2. ANY 2명 동시 승인: 단계 완료 1회, 두 번째는 단계가 넘어갔으면 거부(쓰기 0), 마지막 단계면 두 번째는 상태 가드로 거부.
3. 1명 반려: 문서 `REJECTED`, 이후 다른 합의자 승인 거부·쓰기 0, ANY/ALL 모두. 기안자 알림 1건.
4. 같은 합의자 두 번 승인 → 409 `ALREADY_ACTED`, 집계 불변.
5. 회수 경합: ① 합의자 1명 승인 직후 회수 → 409 `ALREADY_IN_REVIEW` ② 회수 직후 승인 → 기존 "이미 처리 완료" 400, 쓰기 0 ③ 처리 없는 병렬 문서 회수 OK.
6. 단계 건너뜀: 2단계 합의자가 1단계 진행 중 승인 → 403 `NOT_YOUR_TURN`·쓰기 0. 대표 직권 → 단계 SKIPPED·진행. 대표 직권 반려 → `REJECTED`.
7. 다른 회사: 상신에 타사 uid → 400 `PARALLEL_STEP_INVALID`. 다른 회사 `company_code` 문서 id 로 처리 요청 → 문서 없음(경로가 회사 하위). `GET /api/approval/doc` 타사 id → 404, 열람 권한 없는 사용자 → 403.
8. 상신 검증: 합의자 1명·6명·mode `ANY1`·uid 중복·기안자 포함 → 400. 휴가·`is_enterprise_auto` 에 병렬 → 400 `PARALLEL_NOT_SUPPORTED`. 결재 미구독 → 403.
9. 기존 순차 회귀: `approvalProcessing/Withdraw/Creation/ContentHash/DocVisibility` 기존 테스트 전부 통과. 골든 해시 3종(순차 Approvals·Workflow_Docs·결재선 없음)을 **수정 전 HEAD 에서 계산한 값**으로 고정해 일치 단언.
10. 해시: 합의자 순서만 다른 문서는 같은 해시, 합의자 1명 status 변경 시 다른 해시, `approvers` 없는 단계는 키 추가 없음.
11. 재상신: 반려 병렬 문서 재상신 → 모든 `approvers[].status` PENDING·`actedAt` 삭제·포인터 0. 열람: 3번째 합의자가 `canSeeApproval`·`canSeeLeave` 통과, 무관 사용자(타 지점)는 기존 규칙대로. SIGNATURE_REQUIRED 정책에서 서명 없는 합의자 승인은 거부.
12. 알림: 상신·진행·완료·반려 수신자 집합, 실행자 제외, 알림 실패는 처리 결과에 영향 없음.
13. 모바일 분류: 합의자(PENDING)만 "결재 대기", 이미 처리한 합의자는 "처리 완료", 부장급 비구성원은 대기 아님.
