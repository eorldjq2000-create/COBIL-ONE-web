---
intent: PGR10-KFIX3 — 통합 브랜치(6e2bbe5e) 전체 vitest 에서 11-07 기준선에 없던 실패 4개 파일 11건(K1·K5b·K6a·KFIX2 회귀)을 고친다. 개인정보 고지·주민번호 상태 초기화는 코드로 되살리고, 의도적으로 "준비 중"이 된 일괄 붙여넣기는 시험을 새 동작에 맞춘다.
risk: medium
bundle: 같은 원인(화면 v2 이전 회귀) 4건을 한 계약으로 묶음
owns:
  - src/components/trade/TradeUpload.tsx
  - src/components/trade/tradeDocsRender.test.ts
  - src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx
  - src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts
  - src/hooks/warehouse/useBulkTransactionPaste.ts
  - src/hooks/warehouse/useBulkTransactionPaste.test.ts
  - src/hooks/warehouse/useBulkTransactionPaste.legacy-spec.md
  - src/components/trade/tradeUpload.legacy-spec.md
  - src/app/[lang]/hr/insurances/filing/rrnEntry.legacy-spec.md
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - src/locales/ko.json
  - src/components/warehouse/clients/portal/**
  - REPORT_PGR10-KFIX3.md
owns_source: 클로드 확인(11-08 15:40) — 통합 하네스 _int11_harness.log 의 FAIL 4파일과 각 대상 소스의 최근 변경 커밋(git log), 실패 단언 원문을 직접 읽고 열거
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/warehouse src/components/trade src/components/warehouse/clients/portal "src/app/[lang]/hr/insurances/filing" && npx vitest run -c vitest.ui.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/line-guard.mjs && git diff --quiet HEAD -- scripts
attempt: 2
prior_failure:
  - 클로드 계약 오류 — 무역 업로드·주민번호 입력창은 K1·K5b 가 의도적으로 "준비 중" 화면으로 바꾼 것인데 "되살려라"고 써서, 1차가 옛 Firestore 시절 화면(옛 /api/hr/filing·옛 업로드 API 호출)을 통째로 복원했다. 재구성 방향과 반대다.
open:
  - none
---

## 2차 보정 (attempt 2) — 이 절이 아래 1·2번보다 우선한다
- 1·2번을 **취소**한다. `git checkout HEAD -- src/components/trade/TradeUpload.tsx "src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx"` 로 준비 중 화면을 그대로 되돌린다(이 두 파일은 HEAD 와 같아야 한다).
- 대신 4번과 같은 방식으로 시험을 새 동작에 맞춘다:
  - `tradeDocsRender.test.ts` 의 'TradeUpload renders permissions, steps, fees, and disclaimers' 옛 단언 원문을 `src/components/trade/tradeUpload.legacy-spec.md` 에 "서버 업로드 API 연결 후 복원 — 외부 처리 업체(Google Gemini·Upstage) 고지 필수" 제목으로 보존하고, 시험은 준비 중 화면 동작(준비 중 안내가 보이고, 업로드 버튼·파일 입력이 없고, 외부 전송이 일어나지 않음)을 단언하도록 교체.
  - `rrnEntry.logic.test.ts` 의 'resets values state to {} on close' 단언 원문을 `src/app/[lang]/hr/insurances/filing/rrnEntry.legacy-spec.md` 에 "신고 파일 서버 연결 후 복원 — 닫을 때 주민번호 상태 비우기 필수" 제목으로 보존하고, 시험은 준비 중 창이 주민번호 입력 상태를 아예 갖지 않음(useState·입력 칸·apiFetch 없음)을 단언하도록 교체. 같은 시험의 '저장·출력 API 금지' 단언은 그대로 둔다.
- 1차의 3번(포털 번역)·4번(일괄 붙여넣기)은 유지.
- owns 추가: src/components/trade/tradeUpload.legacy-spec.md, src/app/[lang]/hr/insurances/filing/rrnEntry.legacy-spec.md
- 끝나면 verify 를 포그라운드로 돌리고 REPORT 에 2차 결과를 덧붙인다.

포그라운드로만. 하위 에이전트 금지. 하네스·시험은 포그라운드로. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
**시험 단언을 지우거나 약하게(skip·todo·조건 완화) 만들지 마라.** 단, 4번처럼 기능이 의도적으로 바뀐 경우는 새 동작을 검사하는 단언으로 바꿔도 된다(바꾼 단언 목록을 REPORT 에 원문으로).
scripts/ 아래(검사 도구·기준선)는 수정 금지.

## 실패 시험을 먼저 확인
`npx vitest run src/hooks/warehouse/useBulkTransactionPaste.test.ts src/components/trade/tradeDocsRender.test.ts src/components/warehouse/clients/portal/portalModal.logic.test.ts "src/app/[lang]/hr/insurances/filing/rrnEntry.logic.test.ts"` 로 11건 실패를 재현하고 REPORT 에 기록.

## 할 일
1. **무역 서류 업로드 개인정보 고지 복원(코드 수정)** — `TradeUpload.tsx` 화면에 외부 처리 업체 고지(문구에 "Google Gemini", "Upstage" 포함)와 "자동 분류 전" 안내가 다시 보이게 한다. PGR9-K1(a61a7bd6) 이전 내용을 `git show a61a7bd6~1:src/components/trade/TradeUpload.tsx` 로 확인해 같은 의미로 되살린다. 문구는 t() 정적 키로 쓰고 ko.json 에 등록(en·ja·zh 도 번역 추가). tradeDocsRender.test.ts 는 고치지 않는다.
2. **주민번호 입력창 닫을 때 값 비우기 복원(코드 수정, 보안)** — `RrnEntryDialog.tsx` 에서 창을 닫을 때(닫기·취소·완료 모든 경로) 입력값 상태를 `setValues({})` 로 비운다. 시험은 고치지 않는다. 같은 시험의 "저장·출력 API 금지" 단언도 계속 통과해야 한다.
3. **포털 번역 키** — portalModal.logic.test.ts 가 요구하는 대로 portal/ 의 t() 키 전부를 en·ja·zh 에도 넣는다(한글 금지, {자리표시자} 유지). 시험은 고치지 않는다.
4. **창고 일괄 붙여넣기** — PGR10-K6a 가 `useBulkTransactionPaste` 를 "준비 중" 안내(toast.info)로 바꾼 것은 의도된 변경이다(서버 입출고 API 연결 전). 옛 단언 8개 원문은 `src/hooks/warehouse/useBulkTransactionPaste.legacy-spec.md` 에 "서버 입출고 API 연결 후 복원" 제목으로 그대로 옮겨 보존하고, 시험 파일은 새 동작 단언으로 교체한다: 호출 시 toast.info 준비 중 안내 1회, API 호출(fetch·v2 쓰기) 0회, 진행 상태가 남지 않음, 연속 호출해도 예외 없음.
5. 위 verify 를 포그라운드로 실행해 결과 원문을 REPORT_PGR10-KFIX3.md 에 남긴다. 바뀐 파일 목록, 1~4 각각의 전후 요지.
