# REPORT: USG-0 공용 사용량 계량 모듈

## 1. 개요 및 수정 파일 목록 (`owns` 대조)
- intent: USG-0 — 새 기능 5개(택배·전자세금계산서·사내문서 AI·무역서류·배차 문자)가 같이 쓰는 공용 사용량 계량 모듈.
- `owns` 목록 일치 확인 (13개 파일):
  - `src/lib/usage/usageFeatures.ts` (신규)
  - `src/lib/usage/usageFeatures.test.ts` (신규)
  - `src/lib/usage/usagePricingLimits.ts` (신규)
  - `src/lib/usage/usagePricingLimits.test.ts` (신규)
  - `src/lib/usage/planUsage.ts` (신규)
  - `src/lib/usage/planUsage.test.ts` (신규)
  - `src/services/usage/usagePricing.ts` (신규)
  - `src/services/usage/usagePricing.test.ts` (신규)
  - `src/services/usage/usageMonthly.ts` (신규)
  - `src/services/usage/usageMonthly.test.ts` (신규)
  - `src/services/usage/meteredUsage.ts` (신규)
  - `src/services/usage/meteredUsage.test.ts` (신규)
  - `REPORT_USG-0.md` (신규)

## 2. 필수 조건별 충족 근거 (정본 §5 USG-0)
- ① 읽기 단계(`readUsageState`·`readRefundState`)가 모든 `t.get` 을 끝낸 뒤에만 `writeReserveUsage`·`writeRefundUsage` 가 쓰고, 엄격 트랜잭션 목에서 읽기를 쓰기 뒤로 옮기는 변이 시 시험이 실패한다.
  - 근거: [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L29-L65), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L64-L76)
- ② 같은 `unitKey` 로 두 번 호출하면 두 번째는 `replay:true`·쓰기 0·코인 이중 차감 0 이다.
  - 근거: [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L43-L52), [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L67-L77), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L78-L88)
- ③ 환불을 두 번 호출하면 두 번째는 쓰기 0 이고, 환불은 로그의 `charge.month` 문서를 고친다(KST 10-31 23:59 예약 → 11-01 환불 시험).
  - 근거: [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L133-L141), [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L143-L163), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L90-L109)
- ④ 요금 문서 없음·읽기 예외·`charging_enabled` 꺼짐·`coins_per_extra`=0·타입 틀림 → `COUNT_ONLY`, 코인 0, `readTokenState` 호출 0 이다.
  - 근거: [planUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/planUsage.ts#L99-L119), [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L59-L62), [planUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/planUsage.test.ts#L16-L39), [usagePricing.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/usagePricing.test.ts#L48-L62)
- ⑤ 포함량 N−1/N/N+1 과 `units>1` 일부 포함, `N=0` 켜짐은 전부 유료, `included_at_month` 는 월 중 설정 변경에도 그달 고정이다.
  - 근거: [planUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/planUsage.ts#L97-L143), [planUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/planUsage.test.ts#L41-L105)
- ⑥ 코인 부족이면 `INSUFFICIENT_TOKENS` 가 던져지고 로그·월 문서·원장 쓰기가 0 이다.
  - 근거: [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L80-L94), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L111-L120)
- ⑦ `doc_ai_convert` 초과 + `consent` 없음 → `NEEDS_CONSENT`·쓰기 0, 동의 후 300 예약 → 120 정산(180 해제, 유료분부터)이 코인 합계와 맞는다.
  - 근거: [planUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/planUsage.ts#L133-L143), [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L76-L78), [usageMonthly.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/usageMonthly.ts#L125-L157), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L122-L137)
- ⑧ `trade_doc` 체험 마지막 1건에 서로 다른 두 `unitKey` 동시 → 한쪽만 `TRIAL`.
  - 근거: [planUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/planUsage.ts#L68-L95), [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L96-L98), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L139-L148)
- ⑨ 원장 `type` 은 `'USAGE'`, 월 문서 ID 는 하이픈 없는 `YYYYMM`, `unitKey` 에 `/` 가 있으면 `USAGE_KEY_INVALID`.
  - 근거: [usageFeatures.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/usageFeatures.ts#L79-L89), [meteredUsage.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.ts#L84), [meteredUsage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/services/usage/meteredUsage.test.ts#L150-L164)
- ⑩ `ocrTokenLock`·`IdempotencyKeys`·`UsageCounters` 문자열이 새 파일에 0건이고 SDK 메서드 존재 분기가 없다.
  - 근거: `git grep -n -E "UsageCounters|usage_pricing|IdempotencyKeys|ocrTokenLock|typeof [A-Za-z_.]+ === .function." -- src/lib/usage src/services/usage` 출력 0건 검증 통과 (exit code 1)
- ⑪ `usagePricingLimits` 표를 JSON 스냅샷으로 단언한다(A-USG 와 같은 값).
  - 근거: [usagePricingLimits.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/usagePricingLimits.ts#L11-L85), [usagePricingLimits.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-usg-0/src/lib/usage/usagePricingLimits.test.ts#L6-L156)

## 3. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-usg-0


 Test Files  6 passed (6)
      Tests  35 passed (35)
   Start at  03:21:40
   Duration  660ms (transform 325ms, setup 0ms, import 1.12s, tests 46ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
Exit code: 0
