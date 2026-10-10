# DSP-C3 완료 보고서 (REPORT_DSP-C3.md)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/services/logistics/dispatchLinkReissue.ts` (193줄)
- `src/services/logistics/dispatchLinkReissue.test.ts` (168줄)
- `src/services/logistics/dispatchLinkReissue.reject.test.ts` (122줄)
- `src/services/logistics/dispatchEnd.ts` (191줄)
- `src/services/logistics/dispatchEnd.cancel.test.ts` (118줄)
- `src/services/logistics/dispatchEnd.close.test.ts` (112줄)
- `src/app/api/logistics/dispatch/sheets/[id]/link/reissue/route.ts` (45줄)
- `src/app/api/logistics/dispatch/sheets/[id]/link/copy/route.ts` (60줄)
- `src/app/api/logistics/dispatch/sheets/[id]/cancel/route.ts` (33줄)
- `src/app/api/logistics/dispatch/sheets/[id]/close/route.ts` (33줄)
- `src/app/api/logistics/dispatch/sheets/[id]/lifecycle.routes.test.ts` (121줄)
- `REPORT_DSP-C3.md`

## 2. 필수 조건 ① 충족 근거 (파일:줄)
설계 §11-1 DSP-C·H 행 규격:
회수(재발급·취소·마감)는 `pre_hash` 계열 필드를 생성하지 않고 C1의 `revokeDriverLinkInTx`를 호출하여 `pre_epoch + 1` 및 상태 `REVOKED`로 원자적 갱신:
- **재발급**: [dispatchLinkReissue.ts:105-109](file:///A:/안티그래비티/코빌원/MY-DB-dsp-c3/src/services/logistics/dispatchLinkReissue.ts#L105-L109) — `revokeDriverLinkInTx(tx, oldLink, { reason: 'REISSUE', uid: actor.uid, nowMs })`
- **배차 취소**: [dispatchEnd.ts:111](file:///A:/안티그래비티/코빌원/MY-DB-dsp-c3/src/services/logistics/dispatchEnd.ts#L111) — `if (linkObj) revokeDriverLinkInTx(tx, linkObj, { reason: 'CANCEL', uid: actor.uid, nowMs })`
- **배차 마감**: [dispatchEnd.ts:185](file:///A:/안티그래비티/코빌원/MY-DB-dsp-c3/src/services/logistics/dispatchEnd.ts#L185) — `if (linkObj) revokeDriverLinkInTx(tx, linkObj, { reason: 'SHEET_CLOSED', uid: actor.uid, nowMs })`
- 회수 필드 빌더 `buildRevokeLinkFields`(`driverLinkDoc.ts`)에서 `pre_epoch: params.preEpoch + 1`을 적용하며, `pre_hash`, `pre_expires_at`, `pre_replacements` 필드는 일절 생성하지 않음 (verify grep 검증 통과).

## 3. 경합 시험 근거
- **재발급 동시 호출 경합**: [dispatchLinkReissue.reject.test.ts:91-111](file:///A:/안티그래비티/코빌원/MY-DB-dsp-c3/src/services/logistics/dispatchLinkReissue.reject.test.ts#L91-L111)
  - 동일 배차표에 `Promise.all`로 재발급 2건 동시 실행 시 트랜잭션 순차 직렬화로 둘 다 성공하며, 최종적으로 `ACTIVE` 링크는 정확히 1개(마지막 링크), 이전 링크는 `REVOKED`, 배차표의 `link_reissue_count`는 2임을 단언.
- **마감과 재발급 동시 호출 경합**: [dispatchEnd.close.test.ts:99-110](file:///A:/안티그래비티/코빌원/MY-DB-dsp-c3/src/services/logistics/dispatchEnd.close.test.ts#L99-L110)
  - `closeDispatchSheet`와 `reissueDriverLink`를 `Promise.allSettled`로 동시 실행 시, 어느 순서로 커밋되든 최종 저장소 상태에서 `ACTIVE` 링크가 0개임을 단언 (마감이 먼저면 재발급이 409 INVALID_STATUS 거부, 재발급이 먼저면 새 링크가 마감에 의해 즉시 REVOKED).

## 4. verify 결과 및 끝 10줄
모든 게이트(Error leak guard, KST guard, tsc typecheck, eslint max-warnings 0, vitest 94개 파일 / 591개 테스트, line-guard 200줄 제한, grep 검사, test diff 0) exit code 0 통과.

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-dsp-c3

 Test Files  94 passed (94)
      Tests  591 passed (591)
   Start at  15:05:04
   Duration  10.88s (transform 10.30s, setup 0ms, import 97.27s, tests 2.48s, environment 17ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
=== VERIFY ALL PASSED ===
```
