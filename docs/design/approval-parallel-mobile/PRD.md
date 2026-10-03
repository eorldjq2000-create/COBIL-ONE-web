# PRD — 결재 병렬 합의 + 모바일 결재

> 설계 폴더: `docs/design/approval-parallel-mobile/` (PRD · SPEC · FLOW · WIREFRAME). 코드 근거는 `파일:행`(경로는 `src/` 기준, 2026-10-03 조사, 코드 수정 없음).
> 판정 기준(사장님 취지): 종이·메신저 결재나 단순 그룹웨어를 쓰던 회사가 **결재 모듈 하나만으로** 실제 결재선을 운영하게 한다. 국내 그룹웨어의 기본인 합의(병렬)와 모바일 결재가 없으면 옮겨올 이유가 약하다.
> 확정 전제(재논의 안 함): 결재는 단독 판매 모듈(1.5만). `approval.own`(자기 모듈 문서 상신·처리: 휴가=hr, 지출결의=finance, 발주결재=sales) / `approval.general`(일반 기안·양식·다단계, approval 모듈 전용) — `_debate_modules/R9_claude.md` §2, `15_판정표_확정.md`.
> 대상 산출물: 결재선 편집 UI의 "합의 단계", 결재 처리 서버(`approvalProcessing.ts`), 모바일 결재함 `/[lang]/mobile/approval`, 결재 알림.

## 1. 문제

- 결재선은 **한 단계 = 한 명**이다. `current_step_index` 하나가 포인터이고 단계마다 `uid` 하나(`services/approval/approvalProcessing.ts:356-366`, `components/approval/approval-form/useApprovalFormSubmit.ts:82-90`). "재무팀장·영업팀장이 같이 합의" 같은 흔한 결재선을 만들 수 없다.
- 모바일에서 결재할 길이 없다. 모바일 쉘(`app/[lang]/mobile/`)에는 결재 화면이 없고 대시보드 타일은 데스크톱 `/approval`로 보낸다(`mobile/dashboard/components/MobileErpGrid.tsx:79-89`). 그 화면은 7열 표를 가로 스크롤하고(`ApprovalDocTable.tsx:55-66`) 사이드바가 목록 위에 쌓인다(`ApprovalSidebar.tsx:116`).
- **결재 요청이 와도 아무도 모른다.** 상신(`approvalCreation.ts:194`)·단계 진행(`approvalProcessing.ts:445-458`)·최종 승인 어디서도 알림을 만들지 않는다. 주석은 "알림 생성"이라 적혀 있다(`approvalProcessing.ts:131`, `approval.service.ts:13`). 알림 경로 자체(`NotificationTriggerService`)는 있는데 결재가 안 쓴다.
- 기안자 회수는 서버 API만 있고 **화면 버튼이 없다**: `withdrawApprovalDocAction`을 부르는 곳이 없고(`approvalActions.ts:238`) 푸터의 `canWithdraw`는 전달되지 않는다(`ApprovalDetailModal.tsx:186`).

## 2. 사용자

| 사용자 | 하는 일 |
|---|---|
| 기안자 | 결재선에 "합의 단계"(여러 명)를 넣어 상신, 진행 현황 확인, 아무도 처리하기 전이면 회수 |
| 합의자(결재자) | 폰에서 알림 → 상세 → 승인(도장/서명)·반려. 같은 단계 동료의 진행 상황 확인 |
| 대표(master) | 기존처럼 직권 처리(`approvalAuth.ts:100-108`). 합의 단계도 직권으로 닫을 수 있음 |
| 결재 모듈 구독 회사 | 병렬 단계 설정 권한(`approval.general`) |

## 3. 목표

1. **합의 단계**: 한 단계에 2~5명, "전원 합의(ALL)" 또는 "1인 이상(ANY)". 단계가 충족돼야 다음 단계로 간다.
2. **한 명이라도 반려하면 문서 반려**(추천안, §6 결정 3). 합의자 동시 승인도 한 번씩만 정확히 집계(트랜잭션 + 개인별 중복 처리 차단).
3. **기존 문서 불변**: 순차 결재선·완료 문서의 `content_hash`가 한 비트도 달라지지 않는다. 기존 데이터 마이그레이션 없음.
4. **모바일 결재함 375px**: 대기 목록 → 상세 시트 → 승인/반려/서명을 엄지로. 기존 서명·도장·무결성 배지 재사용.
5. **알림**: 기존 앱 내 알림함 재사용. 결재 요청(상신·단계 진행)과 결과(최종 승인·반려)를 해당자에게.
6. 기안자 회수 버튼(데스크톱·모바일 공통).

## 4. 범위 밖 (v1)

- 휴가(`LeaveRequests`)·자동전결(`Workflow_Docs`)의 병렬 결재선. 상신 시 400 `PARALLEL_NOT_SUPPORTED`. 이유: 휴가는 마지막 단계 잔여 검증(`approvalProcessing.ts:398-400`)이, 자동전결은 `current_step_order` 별도 체계(:186-244)와 대시보드 비노출(`app/api/approval/docs/route.ts:95-96`)이 걸린다.
- 합의 단계의 결재 예약(RESERVE). 예약 플래그는 일반 결재에서 **소비하는 코드가 없다**(`approvalProcessing.ts:253`에서 세팅만, 소비는 발주 결재 `app/api/scm/purchase-orders/approve/route.ts:126`뿐).
- 모바일 푸시(FCM). 푸시 API는 있으나(`app/api/notifications/send/route.ts`) 요청자 1인당 시간당 30회 제한(:15-22)이라 서버 팬아웃에 맞지 않는다 → 다음 확인.
- 자기 모듈 문서(휴가·지출결의)의 모바일 처리 화면, 합의 단계 중 합의자 교체, 재상신 시 결재선 수정.
- 데스크톱 "승인 대기" 목록의 서버 불일치 정리(§7-6).

## 5. 성공 기준

- 합의 3명(ALL) 단계: 3명이 **동시에** 승인 → 단계 완료 1회, 다음 단계 포인터 +1 한 번, `content_hash` 1회 기록(마지막 단계라면).
- 1명 반려 → 문서 `REJECTED`, 이후 나머지 합의자의 승인은 거부되고 쓰기 0건.
- 같은 합의자 두 번 클릭 → 두 번째 409 `ALREADY_ACTED`, 집계 불변.
- 합의자 1명이 처리한 뒤 기안자 회수 → 409 `ALREADY_IN_REVIEW`.
- 기존 순차 문서 회귀 테스트 전부 통과, 골든 해시 3종(순차·전결·결재선 없음) 일치.
- 375px에서 가로 스크롤 없이 목록·상세·승인 완료, 버튼 높이 44px 이상(렌더 실측 필요).

## 6. 결정 카드

**카드 A — 데이터 모델**
- **결정**: 병렬 단계도 `approval_line`의 **한 원소**로 두고 선택 필드 `mode`, `approvers[]`만 추가. 포인터(`current_step_index`)·단계 `status` 의미는 그대로(단계 집계값). 단계 `uid`는 첫 합의자(호환용).
- **이유**: (a) 단계를 합의자 수만큼 펼치면(`group_id`) 포인터가 집합이 되어 `ApprovalLineBadges`·회수 판정·RESERVE·해시가 전부 바뀐다. (b) 한 문서 안이라 Firestore 트랜잭션 하나로 동시 승인이 직렬화된다. (c) `approvers` 없는 문서는 기존 코드 경로를 그대로 탄다.
- **제약**: 문서 1MiB(서명 이미지가 `stamp_url`로 문서에 들어간다 — 합의자 5명이면 최대 5장, 크기는 미측정). 합의자 단계당 5명 상한. 파일 200줄 이내(`approvalProcessing.ts`는 이미 477줄 → 줄 수를 늘리지 않고 새 파일로 이동).
- **다음 확인**: `stamp_url` 평균 크기 실측(5명 합의 문서가 목록 API 응답을 얼마나 키우는지).

**카드 B — content_hash 호환**
- **결정**: 정규화 필드는 유지하고, 단계에 `approvers`가 **있을 때만** `mode`와 `approvers[{uid,status,acted_at}](uid 정렬)`을 해시 입력에 추가한다(`approvalContentHash.ts:26-30`).
- **이유**: `approvers`가 없으면 입력 JSON이 기존과 바이트 동일 → 완료 문서 검증(`verify/route.ts:56-58`)이 안 깨진다. 합의자별 상태·시각을 넣지 않으면 합의자 위변조가 해시로 안 잡힌다.
- **제약**: 해시는 완료 시점에 한 번 기록(`approvalProcessing.ts:402-416`)되고 검증 때 현재 문서로 재계산한다 → 합의자 `actedAt`은 한 번 쓰면 다시 쓰지 않는다. 순차 Approvals 경로는 `actedAt`을 안 써서 시각이 해시에 안 묶인다(기존 한계, 변경 안 함).
- **다음 확인**: 골든 해시 3종을 **수정 전 HEAD에서** 계산해 테스트에 고정.

**카드 C — 모바일 구조**
- **결정**: 새 라우트 `/[lang]/mobile/approval`(모바일 쉘 안). 데이터 훅·처리 함수·푸터·서명·무결성 배지는 재사용, `ApprovalDetailModal` 셸은 재사용하지 않고 하단 시트로 새로 만든다. "내 차례" 판정은 순수 함수 하나(`lib/approval/lineHelpers.ts`)로 합쳐 세 곳이 공유.
- **이유**: 데스크톱 모달은 `createPortal`+`max-w-xl max-h-[85vh]`+인쇄 기능(`ApprovalDetailModal.tsx:138-142`)이고 "내 차례" 계산이 인라인(:50-60)이며 같은 계산이 `filterUtils.ts:25-39`·`approvalActions.ts:200-212`에 복사돼 있다. 병렬 대응을 3곳에 따로 넣으면 하나는 빠진다. 데스크톱 `/approval` 반응형화는 헤더·AI 카드·KPI·타임라인이 먼저라(`ApprovalClientWrapper.tsx:71-151`) 375px에서 목록까지 여러 화면 스크롤.
- **제약**: 모바일 쉘은 다크 톤·하단 탭 `pb-28`(`mobile/layout.tsx:11-20`). 결재 모듈 구독 필요(데스크톱 `approval/page.tsx:9`과 동일 가드).
- **다음 확인**: 375px 실렌더 스크린샷, 하단 탭과 겹치는 시트 높이.

**카드 D — 알림**
- **결정**: `NotificationTriggerService.sendNotification`(`services/notification-trigger.service.ts:14`)을 **트랜잭션 성공 뒤** 호출(실패 무시). 이벤트 4종: 상신→1단계 결재자 전원 / 단계 진행→다음 단계 전원 / 최종 승인·반려→기안자.
- **이유**: 결재 처리를 알림 실패로 롤백하면 안 된다(예산 알림도 같은 방식, `expenseBudgetGate.ts:190`). 합의 진행(n/m)마다 알림은 소음이라 제외.
- **제약**: 알림 화면은 `link`를 쓰지 않는다(`mobile/notifications/components/MobileNotificationsContent.tsx` 전체에 link 사용 없음) → 탭 시 이동을 같이 넣어야 의미 있다. 푸시는 범위 밖.
- **다음 확인**: 푸시를 v1에 넣을지(아래 결정 4).

## 7. 사장님 결정 필요 (선택지 · 추천)

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| 1 | 합의자 한 명이 반려하면 | (a) 즉시 문서 반려 (b) 1인 이상(ANY)은 **전원 반려일 때만** 반려 | **(a)**. 예측이 쉽고 순차 반려와 같다. (b)는 먼저 반려한 사람 뒤에 승인이 도착해 결과가 뒤집히는 설명이 필요 |
| 2 | 병렬 단계 설정을 누구에게 | (a) 결재 모듈 구독사만 (b) 지출결의 쓰는 회계 단독사에도 개방 | **(a)**. R9의 "다단계=general"과 일치, 결재 1.5만의 구매 이유 |
| 3 | 대표 직권 처리가 합의 단계에 닿으면 | (a) 단계 전체 즉시 통과(기존 직권 의미) (b) 대표 1표로만 계산 | **(a)**. 현재도 직권은 단계를 SKIPPED로 닫고 진행한다(`approvalProcessing.ts:359-362`). 기록에 "대표 직권승인"이 남음 |
| 4 | 모바일 푸시(FCM)를 v1에 포함? | (a) 앱 내 알림함만 (b) 푸시 포함 | **(a)** 후속. 푸시는 서버 팬아웃 경로·토큰 정리·발송 한도 설계가 따로 필요 |

## 8. 조사에서 확인한 사실 (설계 전제와 어긋난 곳)

1. **알림 없음**: 문서·주석은 알림 생성이라 하나 결재 코드는 알림을 만들지 않는다(§1).
2. **결재 예약은 일반 결재에서 아무 효과가 없다**: 플래그만 세팅(`approvalProcessing.ts:253`). 화면은 "미리 승인 예약하기"를 보여준다(`ApprovalDetailModal.tsx:170-176`).
3. **24시간 대결은 서버가 막는다**: 화면은 24시간 경과 시 누구나 처리 버튼을 연다(`ApprovalDetailModal.tsx:60`, `approvalActions.ts:216-218`). 서버 `resolveApproverAuth`는 `pendingSince`를 받고도 쓰지 않아(`approvalAuth.ts:60-68,100-108`) 대표 외 403. 부장급(`RankWeight>=50`) 노출도 같다(`filterUtils.ts:34-39`). 모바일은 서버 규칙을 따른다(§SPEC 7).
4. **`lib/approval/approvalStateMachine.test.ts`는 운영 코드가 아니다**: 테스트 파일 안에서 자기 함수를 정의해 자기를 검증한다(:1-30). 이 상태기계가 서비스를 지킨다고 읽으면 안 된다.
5. **`approval.own/general` 기능 키는 아직 코드에 없다**: `FeatureKey`는 5종뿐(`lib/subscription/featureAccess.ts:3`), API 게이트는 경로 단위로 4개 모듈 중 하나면 통과(`apiModuleGate.ts:75`). 병렬 상신 가드는 우선 `checkModuleEntitlement(cc,'approval')`(`lib/moduleEntitlement.ts:14`), MT-3 이후 `approval.general`로 교체.
6. **결재 도장 박스가 가짜 WORM 해시를 표시**: 기본값이 빈 문자열의 SHA-256(`components/workflow/WorkflowApprovalStampBox.tsx:27,164`). 호출부가 값을 안 넘겨 모든 문서에 같은 해시가 보인다. 모바일은 이 컴포넌트 대신 실제 `ApprovalIntegrityBadge`(`/api/approval/verify`)를 쓴다.
7. **마스터 더블 클릭 직권 연쇄**: 처리 후 포인터가 다음 단계로 가면 같은 대표의 두 번째 요청이 다음 단계를 직권 승인한다(`approvalProcessing.ts:359-366`, 대표는 순번 외 허용). 병렬 경로에는 `ALREADY_ACTED`로 막지만 순차 경로는 이번에 안 건드린다 → 별도 결함으로 분리 보고.
