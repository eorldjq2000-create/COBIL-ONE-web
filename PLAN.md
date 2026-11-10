---
intent: "PGR43-I18N — 합류 레인 pgr35-all 하네스의 i18n 게이트 실패 3건(점 표기 키 누락 1, 등록 안 된 키 162, 동적 t() 96/92)과 발주 화면 시험 실패 1건(목에 getAccessSession 누락)을 고친다."
risk: low
bundle: "합류 레인 하네스 실패 보정 묶음 — i18n 3건과 발주 시험 목 1건을 한 계약으로 묶음."
owns:
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "src/components/qms/tabs/QmsSqmTab.tsx"
  - "src/components/qms/report/QmsReportModal.tsx"
  - "src/components/SCM/edi/EdiConnectionForm.tsx"
  - "src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx"
  - "src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx"
  - "src/app/[lang]/production/qc/__tests__/qmsThirdRound.ui.test.tsx"
  - "src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx"
  - "src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx"
  - "src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx"
  - "src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx"
  - "I18N_MISSING_PGR43.tsv"
  - "REPORT_PGR43-I18N.md"
owns_source: "클로드 확인(11-11 01:50, 레인 기준 a49f7365). i18n 검사기 scripts/check_i18n.js:5 는 src/locales/ko.json 평면 키만 본다. 동적 판정 정규식은 :71(t 다음에 따옴표가 아니면 동적). 기준선 scripts/harness/baseline.json 의 maxDynamicI18nCalls 92, maxMissingI18nKeys 0. 새 동적 호출 5줄은 QmsSqmTab.tsx:112 와 :130, QmsReportModal.tsx:145 와 :172(6e86c886 PGR33-QU7), EdiConnectionForm.tsx:66(5d6d94b5 PGR33-TU3). 배열 정의는 QmsSqmTab.tsx:91-96 CARDS, QmsReportModal.tsx:115-122 STAT_CARDS 와 :124 PRESETS. 점 표기 누락 키 app.statusSkipped 는 src/components/approval/ApprovalTimelineWidget.tsx:100, 같은 계열 키 app.statusApproved 는 ko.json:578 과 en.json:581 에 있다. 등록 안 된 키 162개 목록(파일, 키)은 이 레인의 I18N_MISSING_PGR43.tsv. 한글 키 관례는 ko 값이 키와 같고 en 에도 대부분 있다(한글 키 9616개 중 en 9041개). 발주 시험 실패 원인은 src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx:28-30 의 lib/v2/auth 목에 getAccessSession 이 없는데 src/lib/v2/client.ts:55 가 그것을 부른다(a3262cea 이후). 같은 목의 선례는 src/components/hr/__tests__/hrTestSupport.ts:11."
verify: "npm run check-i18n && npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
tests_checked: "사전 json 은 거의 모든 시험이 간접으로 읽어 린트가 수백 개를 관련 시험으로 잡는다. 화면 문구가 바뀌는 qms 시험 6개와 발주 시험만 owns 에 넣었고, 나머지는 verify 의 전체 vitest 와 ui vitest 로 확인한다."
open:
  - none
---

# PGR43-I18N — i18n 게이트와 발주 시험 보정

## 할 일 1 — 실패 확인 먼저
`node scripts/check_i18n.js` 를 실행하고, 실패 줄 3개(DOT KEY MISSING, RATCHET EXCEEDED 162, dynamic 96)를 REPORT 에 붙인다. `npx vitest run -c vitest.ui.config.mts src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx` 를 실행하고, 실패 줄 한 줄(`No "getAccessSession" export`)도 붙인다.

## 할 일 2 — 발주 시험 목
`PurchaseOrderForm.v2.ui.test.tsx:28-30` 의 `vi.mock('@/lib/v2/auth', ...)` 반환 객체에 아래를 추가한다(기존 getAccessToken 은 그대로 둔다).
`getAccessSession: async () => ({ user_id: 'u-test', token: 'mock-token', expires_at: Date.now() + 3600000 })`
그래도 `assertCurrentSession`·`expireAccessSession`·`refreshAccessSession` 이 없다는 같은 형태의 오류가 나면, 그 이름만 `async () => undefined`(refreshAccessSession 은 `async () => null`)로 추가한다. 시험의 it 블록·단언·URL 기대값은 바꾸지 않는다.

## 할 일 3 — 동적 t() 5줄 없애기
- `QmsSqmTab.tsx:91-96` CARDS 의 `label: "A등급 (우수)"` 처럼 된 4개를 `label: t("A등급 (우수)")` 로 바꾸고, :112 렌더를 `{item.label}` 로 바꾼다.
- `QmsSqmTab.tsx:130` 헤더 배열을 `[t('공급사'), t('검사 수'), t('합격'), t('불합격'), t('합격률'), t('품질 등급'), t('비고')].map(h => <th key={h} className="p-3">{h}</th>)` 로 바꾼다.
- `QmsReportModal.tsx:115-122` STAT_CARDS 의 label 6개를 같은 방식으로 `t("...")` 로 감싸고, :172 렌더를 `{c.label}` 로 바꾼다.
- `QmsReportModal.tsx:124` PRESETS 의 각 튜플 두 번째 값을 `t("...")` 로 감싸고, :145 렌더를 `{label}` 로 바꾼다.
- `EdiConnectionForm.tsx:66` 을 `setTestResult(res.ok ? t('접속 성공') : ((res as any).message || ediMessageFor(res.code || '')));` 로 바꾼다. 서버가 준 문구는 번역 키가 아니므로 그대로 보여준다.
- 세 배열(CARDS, STAT_CARDS, PRESETS)은 지금 컴포넌트 본문 안에 있어 t 를 쓸 수 있다. 위치를 옮기지 않는다.

## 할 일 4 — 키 등록
- `app.statusSkipped` 를 4개 사전에 넣는다. 값은 ko "건너뜀", en "Skipped", ja "スキップ", zh "已跳过".
- 할 일 3 이 끝난 뒤 `node scripts/check_i18n.js` 를 다시 돌리고, `Missing key` 로 나오는 모든 키(I18N_MISSING_PGR43.tsv 의 162개와 할 일 3 에서 새로 생긴 키)를 ko.json 에 `"키": "키"` 로 추가한다. en·ja·zh 에도 같은 키를 각 언어 번역으로 추가한다. 이미 있는 키의 값은 바꾸지 않는다.
- 사전 파일은 기존 줄 순서를 바꾸지 않고 파일 끝(마지막 `}` 앞)에 덧붙인다. 들여쓰기는 기존과 같은 2칸, 끝에 줄바꿈 하나, BOM 없음. 한글·일본어·중국어가 `?` 로 깨지지 않게 셸 echo 가 아니라 node 스크립트(fs.writeFileSync, utf8)로 쓴다.
- 추가 뒤 `node -e "for (const l of ['ko','en','ja','zh']) JSON.parse(require('fs').readFileSync('src/locales/'+l+'.json','utf8'))"` 가 exit 0 이어야 한다.

## 보고
`REPORT_PGR43-I18N.md` 에 할 일 1 의 실패 줄들, 수정 후 check_i18n 의 결과 줄 3개(DOT KEY 0, missing 0, dynamic 수), 사전별로 추가한 키 수, 발주 시험 통과 줄, verify 각 명령의 exit code 를 적는다.

## 금지
- `scripts/check_i18n.js`·`scripts/harness/baseline.json`·하네스 스크립트 수정 금지(기준선 올리기 금지).
- ApprovalTimelineWidget.tsx 나 그 밖의 화면 파일에서 t() 호출을 지우거나 키 문자열을 바꿔 누락을 피하는 것 금지 — 키는 사전에 등록해서 해결한다.
- 동적 t() 를 템플릿 문자열·String() 감싸기·변수 이름 바꾸기·주석 처리로 검사만 피하는 것 금지. 할 일 3 의 방식만 쓴다.
- 기존 사전 값 변경·키 삭제 금지.
- 시험 it 블록·단언 삭제나 완화, skip 금지. qms 시험 6개는 화면 문구가 바뀌어 깨질 때만 고치고, 기대 문구는 실제 화면에 보이는 한국어 그대로 둔다.
- owns 밖 수정 금지. 커밋하지 않는다.
