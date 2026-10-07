# REPORT_KS.md

## ①②③ 작업 대비 구현 표

| 작업 | 항목 | 대상 파일 | 변경 전 (Before) | 변경 후 (After) |
|---|---|---|---|---|
| ① | 결재 AI 요약 배지 및 생성 | `src/app/[lang]/approval/components/ApprovalClientWrapper.tsx`<br>`src/components/approval/ApprovalAiBriefingCard.tsx`<br>`src/components/approval/ApprovalAiBriefingCard.test.tsx` | - `ai_summary`가 없어도 `pendingTargetDoc.content`를 넘겨 무조건 AI 요약인 척 표시<br>- 브리핑 카드에서 "COBIL AI 결재 요약 브리핑" 배지가 조건 없이 렌더링됨 | - `ai_summary`가 있을 때만 `aiSummary` prop 전달, 없으면 빈 문자열<br>- 본문은 `contentPreview` prop(앞 200자)으로 분리<br>- 배지는 실제 요약이 존재할 때만 렌더링<br>- 요약 없을 시 "결재 내용 미리보기" 제목 및 "AI 요약 생성 (10토큰)" 버튼 제공<br>- 클릭 시 `/api/summarize` 호출(1회), 중복 클릭 방지, 429 시 "오늘 AI 사용 한도를 초과했습니다", 기타 오류 시 "요약을 만들지 못했습니다" 마스킹<br>- 요약 성공 시 카드 상태로 요약 표시 및 배지 전환 (DB 저장 안 함) |
| ② | 생산계획 가짜 값 제거 | `src/app/[lang]/production/mps/components/MpsContent.tsx`<br>`src/app/[lang]/production/mps/components/mpsRealData.ts`<br>`src/app/[lang]/production/mps/components/mpsRealData.test.ts` | - 수주 0건일 때 가짜 수요 `'SO-2026-001'` (수량 900) 자동 주입<br>- 수주 행 수량/품목 누락 시 `qty || 100`, `'PART-ITEM'` 하드코딩 폴백<br>- 설비와 무관하게 `LINE-1`, `LINE-2` 하드코딩 라인 캐파 사용<br>- 금형 없을 때 `435000`/`500000` 타발수 가짜 카드 표시 | - 수주 0건일 때 빈 배열 유지 및 "확정할 수주가 없습니다" 빈 상태 표시<br>- 수량 0 이하/누락 또는 품목코드 누락 행 완전 제외 및 제외 건수 안내 문구 표시<br>- 설비의 `hourly_output_qty > 0`, `max_hours_per_day` 기반으로만 라인 생성. 해당 설비 0개 시 "라인 생산 능력이 설정되지 않았습니다 — 설비에 시간당 생산량을 입력하세요" 빈 상태 표시 및 확정 버튼 비활성화<br>- 설비 문서 및 금형 보증 한도(`max_shots > 0`) 없을 시 금형 타발수 카드 전체 숨김 |
| ③ | 데모 플래그 회사 단위 격리 | `src/contexts/FeatureFlagContext.tsx`<br>`src/contexts/FeatureFlagContext.demo.test.ts` | - 전역 플래그 `globalData.isDemoMode`가 켜지면 전 고객사 화면에 DEMO 데이터가 섞임 | - `isDemoMode`는 `companyData.isDemoMode`만 반영 (전역 `globalData.isDemoMode` 무시)<br>- 회사 코드 없는 분기는 `false`<br>- `// 2026-10-07: 전역 데모 플래그가 전 고객 화면에 가짜 데이터를 섞었다 — 데모가 필요하면 그 회사 문서에만 켠다` 주석 반영<br>- `isAutoScrapingReady`, `isAutoPayReady` 등 타 플래그 정상 동작 유지 |

## 테스트 이름 목록

### 1. `src/components/approval/ApprovalAiBriefingCard.test.tsx`
- `ai_summary 없음 → 배지 없음·버튼 있음·API 0`
- `ai_summary 있음 → 배지 있음·버튼 없음`
- `버튼 클릭 시 → API 1회·성공 시 요약 및 배지 렌더 확인`
- `진행 중 두 번 클릭 → API 1회 (중복 호출 방지)`
- `429 응답 시 → 한도 문구 반환 및 서버 원문 노출 금지`
- `그 외 서버 에러 시 → 실패 문구 반환 및 서버 원문 노출 금지`

### 2. `src/app/[lang]/production/mps/components/mpsRealData.test.ts`
- `수주 0건 전달 시 빈 배열 반환 (가짜 수요 미생성)`
- `qty 0·없음·음수 또는 품목코드 없는 행 제외 및 제외 건수 카운트`
- `설비에 hourly_output_qty 없거나 0 이하이면 라인 빈 배열 반환`
- `설비에 hourly_output_qty가 있으면 라인 생성 및 max_hours 기본값 8 적용`
- `금형 타발수: 설비 없거나 max_shots 없으면 null 반환 (435000 폴백 삭제)`
- `SO-2026-001, PART-ITEM, 435000 문자열 및 숫자가 결과 어디에도 없음`

### 3. `src/contexts/FeatureFlagContext.demo.test.ts`
- `전역 true·회사 없음/false → isDemoMode false (전역 데모 플래그 무시)`
- `회사 true → true (해당 회사 문서에 명시적으로 켠 경우에만 반영)`
- `회사 코드 없음 + 전역 true → false`
- `isAutoPayReady 는 전역 값 그대로 유지`
- `isAutoScrapingReady 는 전역 또는 회사 하나라도 true면 true 유지`

## verify 실제 출력 끝 10줄

```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (46) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (660) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
