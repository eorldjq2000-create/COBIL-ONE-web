# REPORT A-USG: 관리자 앱 공용 사용량 요금 설정

## 1. 수정 및 생성 파일 목록 (owns 대조)
- [x] `src/app/api/admin/usage-pricing/route.ts` (신규, 107줄)
- [x] `src/app/api/admin/usage-pricing/route.test.ts` (신규, 155줄)
- [x] `src/lib/usage/usagePricingLimits.ts` (신규, 187줄)
- [x] `src/lib/usage/usagePricingLimits.test.ts` (신규, 150줄)
- [x] `src/app/usage-pricing/page.tsx` (신규, 67줄)
- [x] `src/components/usage-pricing/UsagePricingForm.tsx` (신규, 152줄)
- [x] `src/components/usage-pricing/usagePricingForm.logic.ts` (신규, 127줄)
- [x] `src/components/usage-pricing/usagePricingForm.logic.test.ts` (신규, 115줄)
- [x] `src/hooks/useUsagePricing.ts` (신규, 142줄)
- [x] `src/components/Sidebar.tsx` (기존 수정, 175줄 - `usage-pricing` 메뉴 1줄 추가)
- [x] `REPORT_A-USG.md` (신규)

*모든 파일이 owns 범위 내에 있으며, 신규 생성 파일 모두 200줄 이하 기준을 엄격 준수하였습니다.*

## 2. 필수 조건 (정본 §5 A-USG ①~⑧) 이행 내역
1. **GET/POST 권한 (①)**: GET은 `verifyAdmin` 통과 관리자 누구나 접근 가능(문서 부재 시 코드 기본값), POST는 `superAdmin: true`만 허용하며 일반 관리자는 403 및 쓰기 0회.
2. **필드 검증 (②)**: §3 허용 필드만 수신(알 수 없는 키/타입 오류/범위 밖 400 반환), `charging_enabled: true`일 때 해당 기능의 숫자 필드가 비었거나 유효하지 않으면 400 반환.
3. **저장 위치 및 격리 (③)**: `SystemConfig/UsagePricing`에 merge로 변경된 기능 맵만 저장하며 `updated_at` 및 `updated_by` 기록. `SystemConfig/Pricing` 문서는 절대 수정하지 않음(쓰기 0회).
4. **감사 로그 및 속도 제한 (④)**: `logAuditEvent('UPDATE_USAGE_PRICING', ...)`에는 변경된 기능 및 필드 이름만 남기고 값은 기록하지 않음. 속도 제한 초과 시 429 반환.
5. **8개 기능 UI 및 일반 관리자 제어 (⑤)**: 정본 §3 표의 8개 기능 전부 렌더링. 일반 관리자 접속 시 모든 입력 필드 및 스위치가 비활성화(disabled).
6. **2단계 활성화 확인 (⑥)**: 과금 켜기 시 확인 문구("이번 달부터 초과분이 코인으로 차감됩니다")를 2번째 클릭으로 수신한 후 활성화.
7. **한도 표 동기화 규격 (⑦)**: 고객 앱(MY-DB) USG-0 사본과 동일한 JSON 스냅샷 고정 문자열 단언 테스트 통과.
8. **제약 준수 (⑧)**: 모든 신규 파일 200줄 이하, 기존 `useSystemApi.ts`, `system-api/page.tsx`, `pricing/route.ts` 불변 유지.

## 3. verify 명령 실제 실행 결과 (exit code: 0)
```
node "A:/안티그래비티/코빌원/MY-DB/scripts/harness/view-inline-guard.mjs" --root . && node "A:/안티그래비티/코빌원/MY-DB/scripts/harness/modal-portal-guard.mjs" --root . && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/admin/usage-pricing src/lib/usage src/app/usage-pricing src/components/usage-pricing src/hooks/useUsagePricing.ts src/components/Sidebar.tsx && npx vitest run src/app/api/admin/usage-pricing src/components/usage-pricing src/lib/usage && node scripts/harness/line-guard.mjs
```

### verify 실행 출력 끝 10줄
```
 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-a-usg


 Test Files  3 passed (3)
      Tests  31 passed (31)
   Start at  03:24:48
   Duration  566ms (transform 107ms, setup 0ms, import 494ms, tests 24ms, environment 0ms)

[line-guard] 현재 200줄 초과 파일 개수: 25 (기준선: 26)
[line-guard] 안내: 200줄 초과 파일 개수(25)가 기준선(26)보다 적습니다. 기준선을 25로 낮출 수 있습니다.
```

## 4. usagePricingLimits 한도 표 JSON 문자열
```json
{"waybill_issue":{"label":"택배 운송장 발행","unit":"발행 건(박스) 1개","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"parcel_tracking":{"label":"택배 배송 추적","unit":"송장 1건","model":"count_only","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"parcel_tracking_manual":{"label":"택배 수동 추적","unit":"지금 조회 1회","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"tax_invoice":{"label":"전자세금계산서","unit":"전송 문서 1장","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"doc_ai":{"label":"사내문서 AI 질문","unit":"질문 1건","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":100000,"integer":true},"coins_per_extra":{"min":1,"max":100,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":300,"coins_per_extra":1}},"doc_ai_convert":{"label":"사내문서 AI 변환","unit":"변환 쪽수 1쪽","model":"capped_consent","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":100,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":1000,"coins_per_extra":1}},"trade_doc":{"label":"무역 서류 인식","unit":"서류 추출 1건","model":"per_unit_trial","fields":{"coins_per_doc":{"min":1,"max":1000,"integer":true},"page_limit":{"min":1,"max":100,"integer":true},"extra_page_coins":{"min":0,"max":100,"integer":true},"free_trial_docs":{"min":0,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"coins_per_doc":10,"page_limit":20,"extra_page_coins":1,"free_trial_docs":10}},"sms_driver":{"label":"배차 문자","unit":"문자 1통","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}}}
```

## 5. 미처리 항목 및 범위 밖 발견 사항
- 처리하지 못한 항목: 없음 (전체 완료)
- 작업 중 발견했으나 고치지 않은 것: 없음
