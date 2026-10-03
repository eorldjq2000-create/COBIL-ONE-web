# FLOW — 결재 병렬 합의 + 모바일 결재

> C4 Level 3 (Component) — 결재 상신·처리·회수·알림의 화면·API·데이터 흐름. 화면 이름은 WIREFRAME.md 번호(W1~W2, M1~M5)와 맞춘다. 서버 규칙은 SPEC §2~§6.

## 1. 사용자 경로

```
[기안자 · 데스크톱] 결재 > 기안서 작성 (ApprovalFormModal.tsx:113 의 ApproverLineSelector 자리)
 └ W1 결재선 편집: 결재자 칩을 추가 → 칩의 [앞 결재자와 합의] 로 한 단계로 묶음 → 단계별 [전원 합의 | 1인 이상]
    └ [상신] → POST /api/approval/approve {action:'CREATE', payload.approval_line[ … {approvers,mode} ]}
       ├ 400 PARALLEL_STEP_INVALID → 토스트 "합의 단계는 2~5명, 중복 없이 지정하세요"
       ├ 400 PARALLEL_NOT_SUPPORTED → "휴가·자동 전결 문서는 합의 단계를 쓸 수 없습니다"(W1 에서 해당 양식 선택 시 합의 묶기 버튼 숨김)
       ├ 403 MODULE_NOT_SUBSCRIBED → "합의 단계는 전자결재 모듈에서 사용할 수 있습니다"(버튼도 구독 없으면 숨김)
       └ 200 → 1단계 합의자 전원에게 알림(앱 내)

[합의자 · 모바일] 알림함 탭 → 알림 탭하면 /[lang]/mobile/approval?c=Approvals&id=…
 └ M1 결재함 [결재 대기 | 내 기안 | 처리 완료] — 대기 카드에 "합의 1/3"
    └ 카드 탭 → M2 상세 시트(GET /api/approval/doc) : 본문·결재선(M5)·의견·무결성 배지
       ├ [승인] → (서명 정책에 따라) M3 도장 확인 또는 전체화면 서명 → POST PROCESS APPROVED
       │    ├ 200 stepDone:false → 시트에 "합의 2/3" 갱신, 내 상태 "승인함"
       │    ├ 200 stepDone:true  → "다음 단계로 넘어갔습니다" (마지막이면 "결재 완료")
       │    ├ 409 ALREADY_ACTED  → 토스트 "이미 처리했습니다", 시트 새로고침
       │    ├ 403 NOT_YOUR_TURN  → 토스트 "아직 내 차례가 아닙니다"
       │    └ 400 "이미 처리 완료된 결재 문서입니다." → 토스트, 시트 닫고 목록 새로고침(반려·회수 직후)
       └ [반려] → M4 사유 입력(필수, 정책 `requireCommentOnReject` 따름) → POST REJECTED → 문서 반려, 기안자 알림

[기안자 · 모바일/데스크톱] 상세의 [회수] (처리한 합의자가 없을 때만 표시, 서버가 최종 판정)
 └ POST WITHDRAW → 200 | 409 ALREADY_IN_REVIEW → "이미 결재가 진행 중입니다", 새로고침
```

## 2. 서버 흐름 (PROCESS, Approvals 경로)

```
인증(verifyUser) → company_code = 토큰 → 컬렉션 허용목록(approve/route.ts:63-69)
 → runTransaction(approvalProcessing.ts:155)
    [읽기] 문서 → 정책 → (병렬 단계면 이 사용자 Users 문서, 대표 직권 판정용)
    ├ 문서 상태 PENDING/IN_PROGRESS 아님 → 던짐(쓰기 0)           (:161)
    ├ 기안자 본인 → 403                                             (:166)
    ├ 단계가 병렬이 아님 → 기존 순차 코드                            (:356~)
    └ 단계가 병렬
        ├ RESERVE → 400 PARALLEL_NOT_SUPPORTED
        ├ 내 합의자 항목이 PENDING 아님 → 409 ALREADY_ACTED
        ├ 합의자도 대표도 아님 → 403 NOT_YOUR_TURN
        ├ REJECTED → 문서 REJECTED (나머지 합의자는 PENDING 그대로)
        └ APPROVED → 내 항목 갱신 → ALL: 전원 승인? / ANY: 1명 → stepDone?
              ├ 아니오 → 문서 1건 update(합의 n/m 의견 추가), 포인터 불변
              └ 예 → 기존 진행 코드: 다음 단계로 포인터 +1 | 마지막이면 APPROVED + content_hash + (지출결의면 전표)
 → 트랜잭션 후: 예산 알림(기존 :465) + 결재 알림(신규) — 실패 무시
 → 200 {success, status, stepDone?, progress?}
```
- 쓰는 문서는 **결재 문서 1건뿐**이다(지출결의 최종 승인 때만 기존대로 비용·전표가 같이 쓰인다 `:421-435`). 그래서 합의자 동시 처리는 문서 하나에 대한 트랜잭션 직렬화로 풀린다.

## 3. 단계·문서 상태

| 단계 구분 | 합의자 상태 | 단계 `status` | 문서 `status` |
|---|---|---|---|
| 대기 중 (현재 단계) | 일부/전부 PENDING | PENDING | PENDING |
| ALL, 2/3 승인 | 승인 2, PENDING 1 | PENDING | PENDING (포인터 불변) |
| ALL 전원 / ANY 1명 승인 | — | APPROVED | 다음 단계로 / 마지막이면 APPROVED |
| 누구든 반려 | 반려 1 | REJECTED | REJECTED (재상신 가능) |
| 대표 직권 승인 | 남은 PENDING → SKIPPED | SKIPPED(진행) | 위와 같음 |
| 회수 | 모두 PENDING일 때만 | — | WITHDRAWN (재상신 가능) |
| 재상신 | 전원 PENDING 으로 초기화 | PENDING | PENDING, 포인터 0 (`approvalWithdraw.ts:137-145`) |

## 4. 동시성·예외

| 상황 | 결과 | 근거 |
|---|---|---|
| 합의자 3명 동시 승인(ALL) | 문서 한 건을 읽은 트랜잭션이 직렬화·재시도되어 마지막 한 건이 stepDone 을 만든다. 포인터는 한 번만 +1 | 모든 상태가 한 문서(SPEC §1), `runTransaction` 기본 재시도(코드에서 미지정 `:155`) |
| 재시도 소진(드문 경우) | 500 "시스템 처리 중 오류" → 사용자는 다시 누름. 상태가 문서에 있으니 중복 집계 없음(이미 반영됐으면 409 `ALREADY_ACTED`) | `approve/route.ts:114-115` |
| 같은 합의자 두 번 클릭 | 두 번째 409 `ALREADY_ACTED`. 클라이언트도 처리 중 버튼 비활성(`ApprovalDetailModal.tsx:63`) | SPEC §2 |
| ANY 두 명이 동시에 승인 | 첫 트랜잭션이 단계를 넘김. 두 번째는 다음 단계 구성원이 아니면 403, 마지막 단계였다면 문서 APPROVED 라 상태 가드로 거부 | `:161` |
| 한 명 반려와 다른 한 명 승인 동시 | 먼저 커밋된 쪽이 이김. 반려가 먼저면 승인은 상태 가드로 거부(쓰기 0), 승인이 먼저여도 ALL 이면 아직 미충족이라 이후 반려가 문서를 반려 | SPEC §9-3 |
| 회수와 승인 동시 | 먼저 커밋된 쪽이 이김. 승인 먼저 → 회수 409, 회수 먼저 → 승인은 "이미 처리 완료" 400 | `approvalWithdraw.ts:28-58` |
| 합의자가 문서 열람 불가 | 방지: `canSeeApproval`·`canSeeLeave` 가 `approvers[]` 포함(안 고치면 3번째 이후 합의자는 문서가 목록에 안 뜸) | `approvalDocVisibility.ts:42-49` |
| 다른 회사 문서 id | 경로가 `Companies/{내 회사}/…` 라 문서 없음. 합의자 uid 가 타사면 상신 단계에서 400 | `approvalProcessing.ts:152`, `approvalCreation.ts:61-66` |
| 대표가 합의 단계 직권 | 단계 SKIPPED 로 닫고 진행. 기록은 "대표 직권승인" | `approvalAuth.ts:107` |
| 결재 모듈 해지 뒤 진행 중 병렬 문서 | 처리는 계속 가능(구독 검사는 상신에서만). 새 병렬 상신은 막힘 | SPEC §5 |
| 기존 순차 문서 | `approvers` 없음 → 기존 코드 경로, 해시 동일 | SPEC §3 |
| 알림 발송 실패 | 결재 결과 영향 없음, 서버 로그만 | `expenseBudgetGate.ts:190-195` 와 동일 방식 |

## 5. 알림 흐름

```
상신 ─────────▶ 1단계 합의자 전원 [결재 요청]            알림함 → 탭 → 모바일 결재함 상세
단계 완료 ────▶ 다음 단계 합의자 전원 [결재 요청]
최종 승인 ────▶ 기안자 [결재 완료]
반려 ─────────▶ 기안자 [결재 반려]
(합의 n/m 진행, 회수, 푸시(FCM)는 v1 에서 발송 없음)
```
- 알림 문서는 수신자별 `Users/{uid}/Notifications`(`notification-trigger.service.ts:60-71`). 모바일 알림함이 이미 구독 중(`MobileNotificationsContent.tsx:37`).

## 6. 데이터가 바뀌는 곳 (순차 vs 병렬)

| 이벤트 | 순차(현재) | 병렬 단계 |
|---|---|---|
| 합의자 승인(미충족) | 해당 없음 | 문서 `approval_line[i].approvers[j]`, `comments` |
| 단계 완료 | `current_step_index`, `pending_since`, `approver_name`, `comments` (`:446-457`) | 같음 + 단계 `status/actedAt` |
| 최종 승인 | `status`, `content_hash`, `hashed_at` (`:403-416`) | 같음 (해시 입력에 `approvers` 포함) |
| 반려 | `status`, 단계 status (`:373-383`) | 같음 + 반려자 항목 |
| 알림 | 없음 | 신규(순차 문서도 같은 알림을 받음) |
