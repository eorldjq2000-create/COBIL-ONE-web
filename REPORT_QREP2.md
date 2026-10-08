# REPORT_QREP2 — 품질 관리도(SPC) 탭 구현 보고서

## 1. 4대 의사결정 카드
- **결정 (Decision)**: 품질(QMS) 화면에 관리도(SPC) 탭(`QmsSpcTab`) 및 X̄-R 차트, 관리 한계(UCL/LCL), 규격 한계(USL/LSL) 표시 기능 추가. 기존 검사 결과(`qms_inspection_results`)의 `item_summary`만 메모리에서 필터링 및 계산하여 복합 색인 및 신규 저장 없이 구현.
- **이유 (Reason)**: 검사 항목별 공정 안정성을 추적하기 위해 기존 저장 데이터를 재활용하며, ASTM/AIAG 표준 X̄-R 관리도 계수(n=2~10)를 사용하여 표준 통계적 품질 관리를 제공함.
- **제약 (Constraint)**: 복합 색인 생성 회피(`spec_id ==` 단일 쿼리 후 메모리 기간 필터), 신규 파일 200줄 이하 원칙 준수, recharts 인라인 스타일 배제(view-inline 가드), 소수점 표기 `toFixed` 사용(`toLocaleString` 금지), `t()` 인자 문자열 리터럴 강제.
- **다음 확인 (Next Action)**: 추후 시료 원본 데이터 축적 시 Cp/Cpk 공정능력지수 연동 단계 진행.

## 2. 기준서 목록 재사용 현황
- 별도 신규 API 생성 없이 기존 `useQmsSpecs` 훅(`@/hooks/qms/useQmsSpecs`, `/api/qms/specs` 호출)을 재사용하여 활성 기준서 및 수치형(NUMERIC) 측정 항목을 동적으로 선택하도록 구현함.

## 3. 수정 및 생성 파일 목록 (owns 대조)
- [x] `src/lib/qms/spc.ts` (신규, 164줄) — SPC 점 추출, 최빈값 n 대표값 선정, ASTM/AIAG 계수 기반 한계(UCL/LCL) 및 규격선/이탈 플래그 계산
- [x] `src/lib/qms/spc.test.ts` (신규, 116줄) — 손계산 예시(n=5) 검증 및 경계조건(점<5, n=1, 결측치, 정렬) 단위 테스트
- [x] `src/app/api/qms/spc/route.ts` (신규, 84줄) — GET `/api/qms/spc` API 라우트 (인증/권한, 메모리 기간 필터, 201건 초과 truncated 처리)
- [x] `src/app/api/qms/spc/route.test.ts` (신규, 126줄) — 401, 403(쿼리 0회), 400, truncated, 기간 필터 단위 테스트
- [x] `src/components/qms/tabs/useQmsSpc.ts` (신규, 71줄) — SPC 데이터 페칭 커스텀 훅
- [x] `src/components/qms/tabs/QmsSpcTab.tsx` (신규, 150줄) — X̄-R 관리도 탭 UI (recharts, 사유 코드 switch t(), truncated 배너)
- [x] `src/components/qms/components/QmsTabNav.tsx` (수정, 123줄) — QmsTab 유니온에 `"spc"` 추가 및 "관리도" 탭 버튼 추가
- [x] `src/components/qms/QmsDashboardView.tsx` (수정) — activeTab === "spc" 일 때 `<QmsSpcTab />` 렌더링 추가
- [x] `src/locales/ko.json` (수정) — 14개 다국어 키 추가
- [x] `src/locales/en.json` (수정) — 14개 다국어 키 추가
- [x] `src/locales/ja.json` (수정) — 14개 다국어 키 추가
- [x] `src/locales/zh.json` (수정) — 14개 다국어 키 추가
- [x] `REPORT_QREP2.md` (신규)

## 4. verify 실행 결과 (Exit Code: 0)

### 실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/qms/spc.ts src/lib/qms/spc.test.ts src/app/api/qms/spc/route.ts src/app/api/qms/spc/route.test.ts src/components/qms/tabs/QmsSpcTab.tsx src/components/qms/tabs/useQmsSpc.ts src/components/qms/components/QmsTabNav.tsx src/components/qms/QmsDashboardView.tsx && npx vitest run src/lib/qms src/app/api/qms/spc src/components/qms src/lib/branch/hqLiteralGuard.test.ts && npm run check-i18n && node scripts/harness/line-guard.mjs
```

### verify 출력 끝 10줄:
```text
[i18n-checker] Currently registered translation keys count: 7569
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
