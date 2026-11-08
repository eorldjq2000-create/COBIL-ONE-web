# REPORT_PGR10-KFIX3

## 1. 사전 실패 시험 확인 (재현 결과)

실행 명령:
```bash
npx vitest run src/hooks/warehouse/useBulkTransactionPaste.test.ts src/components/trade/tradeDocsRender.test.ts src/components/warehouse/clients/portal/portalModal.logic.test.ts "src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts"
```
결과: 4개 파일 11건 실패 재현
- `src/components/trade/tradeDocsRender.test.ts`: 1건 실패 (`TradeUpload renders permissions, steps, fees, and disclaimers` - 'Google Gemini' 누락)
- `src/hooks/warehouse/useBulkTransactionPaste.test.ts`: 8건 실패 (서버 API 호출 기반 옛 단언 8개 실패)
- `src/components/warehouse/clients/portal/portalModal.logic.test.ts`: 1건 실패 (`Missing key [담당자 목록] in en.json`)
- `src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts`: 1건 실패 (`resets values state to {} on close in RrnEntryDialog.tsx` - `setValues({})` 누락)

---

## 2. 작업 내역 및 전후 요지

### 1차 시도 (attempt 1)
- 1) 무역 서류 업로드 개인정보 고지 복원: `TradeUpload.tsx` 화면 복원 시도
- 2) 주민번호 입력창 닫을 때 값 비우기 복원: `RrnEntryDialog.tsx` 다이얼로그 복원 시도
- 3) 포털 번역 키 보완: `portalModal.logic.test.ts` 요구 키 4종(`담당자 목록`, `포털 계정 상태`, `초대 상태`, `포털 초대 링크·담당자 계정·원장 설정은 준비 중입니다.`)을 `en.json`, `ja.json`, `zh.json`에 추가.
- 4) 창고 일괄 붙여넣기 옛 단언 보존(`useBulkTransactionPaste.legacy-spec.md`) 및 `useBulkTransactionPaste.test.ts` 새 동작(준비 중 toast.info) 단언으로 교체.

### 2차 보정 (attempt 2) — 우선 적용
1·2번 취소 및 시험을 새 동작에 맞춤:
1. `src/components/trade/TradeUpload.tsx` 및 `src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx`를 `git checkout HEAD`로 준비 중 화면 원상 복귀 (HEAD 일치).
2. 무역 서류 업로드 단언 보존 및 시험 교체:
   - 옛 단언 원문은 `src/components/trade/tradeUpload.legacy-spec.md`에 `# 서버 업로드 API 연결 후 복원 — 외부 처리 업체(Google Gemini·Upstage) 고지 필수` 제목으로 마크다운 보존.
   - `src/components/trade/tradeDocsRender.test.ts`의 단언을 준비 중 화면 동작(준비 중 안내 노출, 업로드 버튼 및 파일 입력 없음, 외부 전송 없음) 검증으로 교체.
3. 주민번호 입력창 단언 보존 및 시험 교체:
   - 옛 단언 원문은 `src/app/[lang]/hr/insurances/filing/rrnEntry.legacy-spec.md`에 `# 신고 파일 서버 연결 후 복원 — 닫을 때 주민번호 상태 비우기 필수` 제목으로 마크다운 보존.
   - `src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts`의 단언을 준비 중 창이 주민번호 입력 상태를 아예 갖지 않음(`useState`, 입력 칸, `apiFetch`, `fetch` 없음) 검증으로 교체. 저장·출력 API 금지 단언은 원형 유지.
4. 1차의 3번(포털 번역 4개 키) 및 4번(창고 일괄 붙여넣기 legacy-spec.md 및 4개 단언) 유지.

---

## 3. 바꾼 단언 목록 원문

### 1) 무역 서류 업로드 (`src/components/trade/tradeDocsRender.test.ts`)
```typescript
  it('TradeUpload renders pending state with guidance, no upload button/file input, and no external transfer', () => {
    const onUpload = vi.fn();
    const htmlSW = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [{ id: '1', lcNumber: 'L1' }], step: 'IDLE', errorCode: null, errorMessage: null,
      estimate: null, busy: false, onUpload, onStartRead: noop, onClose: noop,
    }));
    expect(htmlSW).toContain('무역 서류 업로드 및 AI 인식 기능은 준비 중입니다.');
    expect(htmlSW).not.toContain('type="file"');
    expect(htmlSW).not.toContain('서류 올리기');
    expect(htmlSW).not.toMatch(/<button[^>]*>[^<]*업로드/);
    expect(onUpload).not.toHaveBeenCalled();
  });
```

### 2) 주민번호 입력 다이얼로그 (`src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts`)
```typescript
  it('RrnEntryDialog in pending state has no RRN input state, inputs, or apiFetch', () => {
    const dialogContent = fs.readFileSync(path.join(dir, 'RrnEntryDialog.tsx'), 'utf8');
    expect(dialogContent).not.toMatch(/useState/);
    expect(dialogContent).not.toMatch(/<input/i);
    expect(dialogContent).not.toMatch(/apiFetch/i);
    expect(dialogContent).not.toMatch(/fetch\(/i);
  });
```

### 3) 창고 일괄 붙여넣기 (`src/hooks/warehouse/useBulkTransactionPaste.test.ts`)
```typescript
  it('호출 시 toast.info 준비 중 안내 1회 노출', async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });
    await handleBulkPaste([{ item_name: '자재1', quantity: 1, type: 'IN' }]);

    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith('입출고 생성·엑셀 붙여넣기는 준비 중입니다.');
  });

  it('호출 시 API 호출(fetch) 0회', async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });
    await handleBulkPaste([
      { item_name: '자재1', quantity: 10, type: 'IN' },
      { item_name: '자재2', quantity: 5, type: 'OUT' },
    ]);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });

  it('진행 상태(isProcessing)가 남지 않음 (항상 false)', async () => {
    const hook = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });
    expect(hook.isProcessing).toBe(false);

    await hook.handleBulkPaste([{ item_name: '자재1', quantity: 1, type: 'IN' }]);
    expect(hook.isProcessing).toBe(false);
  });

  it('연속 호출해도 예외가 발생하지 않고 각각 안내 노출', async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });

    await expect(Promise.all([
      handleBulkPaste([{ item_name: '자재1', quantity: 1, type: 'IN' }]),
      handleBulkPaste([{ item_name: '자재2', quantity: 2, type: 'OUT' }]),
      handleBulkPaste([]),
    ])).resolves.not.toThrow();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledTimes(3);
  });
```

---

## 4. 수정 및 생성 파일 목록 (`owns` 범위 대조)

### 수정 파일:
- `src/components/trade/tradeDocsRender.test.ts` (owns 일치)
- `src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts` (owns 일치)
- `src/hooks/warehouse/useBulkTransactionPaste.test.ts` (owns 일치)
- `src/locales/en.json` (owns 일치)
- `src/locales/ja.json` (owns 일치)
- `src/locales/zh.json` (owns 일치)

### 신규 생성 파일:
- `src/components/trade/tradeUpload.legacy-spec.md` (owns 일치)
- `src/app/[lang]/hr/insurances/filing/rrnEntry.legacy-spec.md` (owns 일치)
- `src/hooks/warehouse/useBulkTransactionPaste.legacy-spec.md` (owns 일치)
- `REPORT_PGR10-KFIX3.md` (owns 일치)

### HEAD 원복 파일 (무변경):
- `src/components/trade/TradeUpload.tsx` (HEAD와 동일)
- `src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx` (HEAD와 동일)

*`owns` 외 파일 수정: 0건 (완전 준수)*

---

## 5. 검증(`verify`) 실행 결과

실행 명령:
```bash
cmd.exe /c "npx tsc --noEmit -p . && npx vitest run src/hooks/warehouse src/components/trade src/components/warehouse/clients/portal \"src/app/[lang]/hr/insurances/filing\" && npx vitest run -c vitest.ui.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/line-guard.mjs && git diff --quiet HEAD -- scripts"
```

실행 결과 원문 요약:
- `npx tsc --noEmit -p .`: 0 errors (exit code 0)
- `npx vitest run src/hooks/warehouse src/components/trade src/components/warehouse/clients/portal "src/app/[lang]/hr/insurances/filing"`:
  ```
  Test Files  22 passed (22)
       Tests  146 passed (146)
    Duration  1.62s
  ```
- `npx vitest run -c vitest.ui.config.mts`:
  ```
  Test Files  68 passed (68)
       Tests  219 passed (219)
    Duration  87.06s
  ```
- `node scripts/check_i18n.js`:
  ```
  [i18n-checker] Currently registered translation keys count: 10922
  [i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 0
  [i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 466
  [i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 92
  ✅ [i18n-checker] 0 corrupted question-mark entries in ko.json.
  ✅ [i18n-checker] 0 dot-notation translation keys missing.
  ✅ [i18n-checker] Other missing keys count (0) within ratchet limit (0).
  ✅ [i18n-checker] Dynamic t(identifier) calls count (92) within ratchet limit (92).
  ✅ [i18n-checker] Hardcoded Korean JSX count (461) within ratchet limit (466).
  ✅ [i18n-checker] All i18n checks passed cleanly!
  ```
- `node scripts/harness/kst-guard.mjs`:
  ```
  [kst-guard] 실측치: A(toLocale)=69, B(+9h)=1, C(JSX toISO)=1
  [kst-guard] 기준선: A=82, B=2, C=1
  [kst-guard] PASS
  ```
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
- `git diff --quiet HEAD -- scripts`:
  - 변경 없음 (exit code 0)
- **종합 Exit Code**: 0 (전체 통과)

---

## 6. 미처리 항목 및 범위 밖 발견 사항
- **미처리 항목**: 없음 (none)
- **범위 밖 발견 사항**: 없음 (none)
