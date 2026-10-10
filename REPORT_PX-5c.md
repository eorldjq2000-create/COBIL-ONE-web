# REPORT PX-5c — 크론 ② 재조회 + 고아 송장 취소 실행 보고

## 1. 개요 및 최종 판정
- **작업명**: PX-5c — 택배 자동 처리 크론 ② 재조회 단계 + 고아 송장(ORPHAN) 취소
- **상태**: **완료 (PASS, exit code: 0)**
- **특이사항**: attempt 1에서 `applyCancelOutcome`의 ORPHAN 상태 미지원으로 중단 후, attempt 2 계약에 따라 `parcelCancelApply.ts`를 확장하여 ORPHAN 출발 취소(CRON 액터)를 성공적으로 통합 지원함.

---

## 2. 실패 처리 시각 필드명 확인
- **파일**: `src/services/logistics/parcelIssueFinalize.ts:166`
- **필드명**: `finalized_at` (number in ms)
- `parcelResolveSteps.ts:85` 및 `parcelMarkFailed.ts:91`에서 FAILED 상태로 전이될 때 `failedExtra` (`was_unknown`, `relookup_at`)와 함께 `finalized_at: nowMs`가 기록됩니다. 재조회 시각 계산 시 `nowMs - finalized_at >= 24시간(86,400,000ms)`을 기준으로 중단(`relookup_at: null`) 또는 2시간 연장(`nowMs + 7,200,000ms`)을 판정합니다.

---

## 3. applyCancelOutcome 판정 및 attempt 2 확장 내역
- **1차 판정 (attempt 1)**: `src/services/logistics/parcelCancelApply.ts` 49행 조기 반환(`issue.state !== 'CANCEL_PENDING'`) 및 87행 `planTransition` 시작 상태 고정(`from: 'CANCEL_PENDING'`)으로 인해 ORPHAN 건 취소 불가 판정 및 중단 보고.
- **2차 확장 (attempt 2)**:
  - 49행 조기 반환 조건 확장: `issue.state === 'CANCEL_PENDING'` 또는 (`issue.state === 'ORPHAN'` && `transitionActor === 'CRON'` && `outcome === 'CANCELED'`)인 경우 정상 진행.
  - `planTransition` 시작 상태를 `issue.state`로 동적 지정 (`from: 'ORPHAN'` -> `to: 'CANCELED'`, actor: 'CRON', delta: -1).
  - 출하 문서의 `waybills`에 송장 번호가 존재할 때만 `prepareDeleteWaybill` 실행 (출하에 미부착된 고아 송장 안전 처리).
  - 코인 반환(`readRefundState` / `writeRefundUsage`) 및 사용량 `succeeded: -1`, idem 동기화는 기존 CANCELED 공통 경로 재사용.

---

## 4. 항목별 처리 결과
| 번호 | 항목 | 파일 | 결과 | 비고 |
|---|---|---|---|---|
| 0 | 취소 처리 확장 | `src/services/logistics/parcelCancelApply.ts` | **완료** | ORPHAN + CRON 취소 지원 (162줄) |
| 1 | 취소 확장 시험 | `src/services/logistics/parcelCancelApply.orphan.test.ts` | **완료** | 5개 단위 시험 전체 통과 (194줄) |
| 2 | 크론 알림 모듈 | `src/services/logistics/parcelCron/parcelCronAlerts.ts` | **완료** | 끝 4자리 마스킹, WARNING, 실패 삼킴 (88줄) |
| 3 | 크론 알림 시험 | `src/services/logistics/parcelCron/parcelCronAlerts.test.ts` | **완료** | 5개 단위 시험 전체 통과 (90줄) |
| 4 | 복구 단계 수정 | `src/services/logistics/parcelCron/recoverStage.ts` | **완료** | ORPHAN 제외, manual_required 알림 1회 (163줄) |
| 5 | 복구 단계 시험 | `src/services/logistics/parcelCron/recoverStage.orphan.test.ts` | **완료** | ORPHAN 쿼리 제외 및 1회 알림 단언 통과 (114줄) |
| 6 | 고아 송장 취소 | `src/services/logistics/parcelCron/orphanCancel.ts` | **완료** | issueRef 확보 후 취소, 5회 실패 시 주차 및 알림 (169줄) |
| 7 | 고아 송장 시험 | `src/services/logistics/parcelCron/orphanCancel.test.ts` | **완료** | 8개 시나리오 전수 통과 (199줄) |
| 8 | 재조회 단계 구현 | `src/services/logistics/parcelCron/relookupStage.ts` | **완료** | ⓐ 재조회 20건 + ⓑ 잔여량 고아 취소 연계 (159줄) |
| 9 | 재조회 단계 시험 | `src/services/logistics/parcelCron/relookupStage.test.ts` | **완료** | 7개 시나리오 전수 통과 (195줄) |

---

## 5. 수정한 파일 목록 (`owns` 대조)
수정 및 생성된 모든 파일은 PLAN.md의 `owns` 목록과 100% 일치하며, 200줄 초과 파일 없음(Line Guard 28/28 통과):
- `src/services/logistics/parcelCancelApply.ts` (162줄, modified)
- `src/services/logistics/parcelCancelApply.orphan.test.ts` (194줄, created)
- `src/services/logistics/parcelCron/parcelCronAlerts.ts` (88줄, created)
- `src/services/logistics/parcelCron/parcelCronAlerts.test.ts` (90줄, created)
- `src/services/logistics/parcelCron/recoverStage.ts` (163줄, modified)
- `src/services/logistics/parcelCron/recoverStage.orphan.test.ts` (114줄, created)
- `src/services/logistics/parcelCron/orphanCancel.ts` (169줄, created)
- `src/services/logistics/parcelCron/orphanCancel.test.ts` (199줄, created)
- `src/services/logistics/parcelCron/relookupStage.ts` (159줄, modified)
- `src/services/logistics/parcelCron/relookupStage.test.ts` (195줄, created)
- `REPORT_PX-5c.md` (modified)

*PLAN.md 및 owns 외 파일은 커밋 대상에서 완전 제외됨.*

---

## 6. verify 실제 실행 결과 (끝 10줄)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-px-5c

 Test Files  59 passed (59)
      Tests  316 passed (316)
   Start at  15:07:38
   Duration  7.93s (transform 8.52s, setup 0ms, import 72.97s, tests 2.56s, environment 11ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Exit code: 0
