# REPORT — T-7a 무역 서류 목록 + 서류 올리기 창(화면)

## 1. 개요 및 계약 준수
- **계약**: T-7a 무역 서류 목록 및 2단계 올리기 창 (`PLAN.md`)
- **작업 범위**: `owns` 목록 내 16개 파일만 생성/수정 (서버·API·firestore.rules 등 외부 파일 무수정)
- **요금 통제**: 서류 등록 및 업로드 완료 후 `READY` 단계에서 예상 요금을 보여주고 대기하며, 사용자가 `[읽기 시작]`을 눌러야만 `extract` 호출 (미동의 상태에서 extract 호출 0건 보장)

## 2. 0번 사전 검증 및 첫 실패 요약
- **사전 검증 내역**:
  - `hasPermission(appUser, 'canViewSales')`: `clientPermissions.ts` L65-81 검증 완료 (ViewKey 타입 호환 확인)
  - `SubscriptionGuard feature="trade"`: `SubscriptionGuard.tsx` L15-40 및 `featureAccess.ts` 호환 확인
  - `apiFetch` 4xx 동작: `apiClient.ts` L132 정상 Response 반환 및 401 redirect 동작 확인
  - `tradeDocUploaded.ts`: L47-53 `UPLOADED` 상태 서류 재생 호출 시 200 `{ status: 'UPLOADED', page_count, estimated_coins, free_trial_left }` 반환 확인
- **0번 첫 실행 실패 요약 (TDD)**:
  `Test Files 3 failed (3) — Cannot find module './tradeDocList.logic', './tradeUpload.logic', '/src/components/trade/TradeDocList'`

## 3. 핵심 무결성 가드 줄 번호
- **동시 1건 처리 (`busyRef`)**:
  `src/components/trade/useTradeUpload.ts`
  - L26: `const busyRef = useRef(false);`
  - L58: `if (busyRef.current) return false;` (`upload` 가드)
  - L127: `if (step !== 'READY' || !docId || busyRef.current) return false;` (`startRead` 가드)
  - L178: `if (busyRef.current) return false;` (`resume` 가드)
- **같은 입력 재시도 시 같은 멱등 키 재사용 (`shouldRenewKey` 호출)**:
  `src/components/trade/useTradeUpload.ts`
  - L72: `if (shouldRenewKey(sigRef.current, nextSig) || !keyRef.current) keyRef.current = newIdemKey();`
- **목록 요청 순번 (`seqRef`) 늦은 응답 폐기**:
  `src/components/trade/useTradeDocList.ts`
  - L33: `const seqRef = useRef(0);`
  - L47: `const currentSeq = ++seqRef.current;`
  - L58, L78, L97: `if (!aliveRef.current || currentSeq !== seqRef.current) return;`

## 4. 로케일 키 추가 내역
- **추가된 고유 키 수**: 59개 (CRLF 유지, BOM 없음, 기존 키 보존 및 파일 끝 항목 뒤 추가)
- 대상 파일: `src/locales/ko.json`, `src/locales/en.json`, `src/locales/ja.json`, `src/locales/zh.json` (각 언어별 실번역 적용, 한글 잔존 0)

## 5. 수정한 파일 목록 (`owns` 대조)
- [x] `src/components/trade/tradeDocList.logic.ts` (196줄, <= 200줄)
- [x] `src/components/trade/tradeDocList.logic.test.ts` (160줄, <= 200줄)
- [x] `src/components/trade/tradeUpload.logic.ts` (141줄, <= 200줄)
- [x] `src/components/trade/tradeUpload.logic.test.ts` (167줄, <= 200줄)
- [x] `src/components/trade/tradeUploadRequests.ts` (128줄, <= 200줄)
- [x] `src/components/trade/useTradeDocList.ts` (162줄, <= 200줄)
- [x] `src/components/trade/useTradeUpload.ts` (189줄, <= 200줄)
- [x] `src/components/trade/TradeDocList.tsx` (193줄, <= 200줄)
- [x] `src/components/trade/TradeUpload.tsx` (145줄, <= 200줄)
- [x] `src/components/trade/tradeDocsRender.test.ts` (125줄, <= 200줄)
- [x] `src/app/[lang]/orders/trade-docs/page.tsx` (79줄, <= 200줄)
- [x] `src/locales/ko.json`
- [x] `src/locales/en.json`
- [x] `src/locales/ja.json`
- [x] `src/locales/zh.json`
- [x] `REPORT_T-7a.md`
(총 16개 파일 모두 `owns` 범위 내)

## 6. 검증 (verify) 실행 결과
- **실행 명령**:
  `node scripts/harness/view-inline-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/trade "src/app/[lang]/orders/trade-docs" && npx vitest run src/components/trade && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run check-i18n && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0 && test "$(grep -rlE 'localStorage|sessionStorage|console\.' src/components/trade | wc -l)" = 0 && node -e "for (const l of ['ko','en','ja','zh']) { const b=require('fs').readFileSync('src/locales/'+l+'.json'); if (b[0]===0xEF) process.exit(1); JSON.parse(b.toString('utf8')); }"`
- **Exit Code**: 0 (PASS)
- **Verify 끝 10줄 출력**:
```
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 991 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[i18n-checker] Currently registered translation keys count: 8497
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (100) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (659) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
```

## 7. 커밋 및 Git Log
- **커밋 메시지**:
  `feat(trade): T-7a 무역 서류 목록과 올리기 창(상태 탭·번호 검색·신용장 필터, 파일 해시 계산 후 등록→업로드→검사까지 올리고 예상 요금을 보여 준 뒤 [읽기 시작] 을 눌러야 읽기, 같은 입력의 재시도는 같은 멱등 키) — 서버는 그대로`
- **git log -1 --format=%s 확인**:
  `feat(trade): T-7a 무역 서류 목록과 올리기 창(상태 탭·번호 검색·신용장 필터, 파일 해시 계산 후 등록→업로드→검사까지 올리고 예상 요금을 보여 준 뒤 [읽기 시작] 을 눌러야 읽기, 같은 입력의 재시도는 같은 멱등 키) — 서버는 그대로`

## 8. 처리하지 못한 항목 및 범위 밖 발견 사항
- **처리하지 못한 항목**: 없음 (PLAN.md 의 모든 요구사항 100% 이행)
- **범위 밖 발견 사항**:
  - `src/app/[lang]/orders/trade-docs/[id]/page.tsx` 등 상세 화면, 확정/취소/삭제는 T-7b 계약 범위이므로 구현하지 않음.
  - 신용장 등록 폼(LcForm) 및 메뉴/라우트 등록(`operations.ts`, `featureAccess.ts`)은 T-7c 계약 범위이므로 건드리지 않음.
