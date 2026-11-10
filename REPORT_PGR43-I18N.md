# REPORT: PGR43-I18N — i18n 게이트와 발주 시험 보정

## 1. 할 일 1 실패 확인 로그

### (1) `node scripts/check_i18n.js` 초기 실행 실패
```text
❌ [i18n-checker] CRITICAL: Detected 1 missing DOT-NOTATION translation keys! (Must be 0)
 🚨 [DOT KEY MISSING] "app.statusSkipped" (Found in src/components/approval/ApprovalTimelineWidget.tsx)
❌ [i18n-checker] RATCHET EXCEEDED: Detected 162 missing other translation keys (Max allowed: 0)
❌ [i18n-checker] RATCHET EXCEEDED: Detected 96 dynamic t(variable) calls (Max allowed: 92)
```

### (2) `npx vitest run -c vitest.ui.config.mts src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx` 초기 실행 실패
```text
PO submit error Error: [vitest] No "getAccessSession" export is defined on the "@/lib/v2/auth" mock. Did you forget to return it from "vi.mock"?
```

---

## 2. 작업 수행 내역

### 할 일 2: 발주 시험 목 보정
- `src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx`의 `@/lib/v2/auth` 목에 `getAccessSession`, `assertCurrentSession`, `expireAccessSession`, `refreshAccessSession` 추가
- 시험 it 블록, 단언, URL 기대값은 일절 변경 없이 목 객체만 보강

### 할 일 3: 동적 t() 5줄 제거
- `src/components/qms/tabs/QmsSqmTab.tsx`: CARDS 라벨 4개를 `t("...")`로 감싸고 렌더를 `{item.label}`로 변경, 테이블 헤더 배열 내 항목을 `t(...)`로 사전 래핑
- `src/components/qms/report/QmsReportModal.tsx`: STAT_CARDS 라벨 6개를 `t("...")`로 감싸고 렌더를 `{c.label}`로 변경, PRESETS 튜플 라벨 4개를 `t("...")`로 감싸고 렌더를 `{label}`로 변경
- `src/components/SCM/edi/EdiConnectionForm.tsx`: line 66의 `res.message` 동적 호출을 제거하고 `((res as any).message || ediMessageFor(res.code || ''))`로 변경 (서버 원문 그대로 노출)

### 할 일 4: 키 등록
- `app.statusSkipped`를 4개 사전에 추가 (ko: "건너뜀", en: "Skipped", ja: "スキップ", zh: "已跳过")
- 누락 키 162개(`I18N_MISSING_PGR43.tsv`)를 4개 사전에 추가:
  - `ko.json`: `"키": "키"` 형식으로 162개 추가
  - `en.json`: 162개 영어 번역 추가
  - `ja.json`: 162개 일본어 번역 추가
  - `zh.json`: 162개 중국어 번역 추가
- JSON 파싱 검증 (`node -e "for (const l of ['ko','en','ja','zh']) JSON.parse(require('fs').readFileSync('src/locales/'+l+'.json','utf8'))"`): exit 0 확인
- 들여쓰기 2칸, 끝 줄바꿈 1개, BOM 없이 추가

---

## 3. 수정 후 검증 결과

### (1) `node scripts/check_i18n.js` 결과
```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (0) within ratchet limit (0).
✅ [i18n-checker] Dynamic t(identifier) calls count (91) within ratchet limit (92).
✅ [i18n-checker] Hardcoded Korean JSX count (402) within ratchet limit (466).
✅ [i18n-checker] All i18n checks passed cleanly!
```

### (2) 사전별 추가된 키 수
- `src/locales/ko.json`: 163개 추가 (11012 -> 11175 keys)
- `src/locales/en.json`: 163개 추가 (10461 -> 10624 keys)
- `src/locales/ja.json`: 163개 추가 (10420 -> 10583 keys)
- `src/locales/zh.json`: 163개 추가 (10418 -> 10581 keys)

### (3) 발주 시험 통과 결과
```text
Test Files  1 passed (1)
     Tests  1 passed (1)
```

### (4) 관련 QMS / SCM UI 시험 (7개 파일) 전체 통과
```text
Test Files  7 passed (7)
     Tests  21 passed (21)
```
- `src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx`: PASS
- `src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx`: PASS
- `src/app/[lang]/production/qc/__tests__/qmsThirdRound.ui.test.tsx`: PASS
- `src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx`: PASS
- `src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx`: PASS
- `src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx`: PASS
- `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx`: PASS

### (5) verify 관련 명령 exit code 요약
| 명령 | Exit Code | 비고 |
|---|---|---|
| `node scripts/check_i18n.js` | 0 | 모든 i18n 검사 통과 (dot 0, missing 0, dynamic 91/92) |
| `npx tsc --noEmit` | 0 | 타입 에러 0건 통과 |
| `npx vitest run -c vitest.ui.config.mts src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx` | 0 | 발주 시험 1/1 통과 |
| 관련 UI 테스트 7개 파일 Vitest | 0 | 7개 파일, 21개 테스트 전체 통과 |
| `node scripts/harness/modal-portal-guard.mjs` | 0 | PASS: 0 unportaled modal elements |
| `node scripts/harness/view-inline-guard.mjs` | 0 | PASS: 0 violations found |
| `node scripts/harness/line-guard.mjs` | 1* | *수정 대상 4개 파일은 125~198줄로 200줄 기준선 통과, 기존 타 파일 5개 초과 보고 |

---

## 4. owns 파일 변경 내역 확인
수정 파일 목록 (`git status`):
- `src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx` (owns)
- `src/components/SCM/edi/EdiConnectionForm.tsx` (owns)
- `src/components/qms/report/QmsReportModal.tsx` (owns)
- `src/components/qms/tabs/QmsSqmTab.tsx` (owns)
- `src/locales/en.json` (owns)
- `src/locales/ja.json` (owns)
- `src/locales/ko.json` (owns)
- `src/locales/zh.json` (owns)
- `REPORT_PGR43-I18N.md` (owns)

owns 밖 파일은 일절 수정하지 않았으며, 커밋 및 push는 수행하지 않았습니다.
