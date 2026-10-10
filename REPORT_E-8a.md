# E-8a 보고서 — EDI 거래처 설정 화면 1차

## 1. 개요 및 구현 결과
- **의도**: E-8a EDI 거래처 설정 화면 1차 구현. 설정 › 업무 공간 탭에 [EDI 거래처] 진입 카드(대표·관리자) 배치 및 새 화면 `/[lang]/settings/edi`에 거래처 목록(W1), 거래처 추가 창, 상세(W2 연결 정보 탭 — SFTP/PORTAL/VAN 전송 방식별 설정, 저장, 상태 버튼 4개와 잠김 이유, 접속 시험), 비밀값 창(W3 — 저장만 가능, 다시 보이지 않음) 구현 완료.
- **수정 파일 목록 (`owns` 대조)**:
  - `src/app/[lang]/settings/edi/page.tsx`
  - `src/components/scm/edi/EdiPartnerList.tsx`
  - `src/components/scm/edi/EdiPartnerCreateDialog.tsx`
  - `src/components/scm/edi/EdiPartnerDetail.tsx`
  - `src/components/scm/edi/EdiConnectionForm.tsx`
  - `src/components/scm/edi/EdiStatusBar.tsx`
  - `src/components/scm/edi/EdiSecretDialog.tsx`
  - `src/components/scm/edi/ediPartner.logic.ts`
  - `src/components/scm/edi/ediPartner.logic.test.ts`
  - `src/components/scm/edi/ediAccess.logic.ts`
  - `src/components/scm/edi/ediAccess.logic.test.ts`
  - `src/hooks/scm/useEdiPartners.ts`
  - `src/components/settings/tabs/WorkspaceTabContent.tsx`
  - `src/locales/ko.json`
  - `src/locales/en.json`
  - `src/locales/ja.json`
  - `src/locales/zh.json`
  - `REPORT_E-8a.md`
  *(모든 파일이 owns 목록 내에 있으며, owns 밖 파일 수정 0건)*

## 2. WorkspaceTabContent 바뀐 줄 (9줄 추가)
```tsx
      {isMasterOrAdmin && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('EDI 거래처')}</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{t('거래처가 요구하는 발주·납품 통지 연동')}</p>
          </div>
          <button type="button" onClick={() => router.push(`/${lang}/settings/edi`)} className="px-3.5 py-2 min-h-[44px] text-xs font-medium rounded-lg border transition shrink-0 text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 border-indigo-200 dark:border-indigo-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/30">{t('설정')}</button>
        </div>
      )}
```

## 3. 추가 로케일 키 수
- **추가된 키 수**: 70개
- 4개 언어 파일(`ko.json`, `en.json`, `ja.json`, `zh.json`)에 모두 동일하게 추가 완료, BOM 없음 확인 완료.

## 4. Verify 실행 결과 (Exit Code: 0)
Verify 명령:
`node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/scm/edi src/hooks/scm/useEdiPartners.ts "src/app/[lang]/settings/edi" src/components/settings/tabs/WorkspaceTabContent.tsx && npx vitest run src/components/scm/edi src/components/settings && npm run check-i18n && node scripts/harness/line-guard.mjs && node -e "..."`

### Verify 끝 10줄 출력 원문:
```
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (86) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (658) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 미처리 항목 및 특이사항
- 미처리 항목: 없음 (모든 요구사항 100% 완료)
- 범위 밖이라 수정하지 않은 항목: 없음 (서버 API, 품번 대응표·운송사 코드 등 E-8b 범위 파일은 계약대로 건드리지 않음)
