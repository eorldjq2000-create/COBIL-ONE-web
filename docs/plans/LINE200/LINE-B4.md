---
intent: LINE-B4 — QMS·전표 API 라우트 3개 200줄 분할 (서버 트랜잭션). 2026-11-03 전수 검수에서 200줄 초과로 남은 파일을 동작 변경 없이 나눈다.
risk: high
owns:
  - "src/app/api/qms/inspections/**"
  - "src/app/api/qms/capas/**"
  - "src/app/api/finance/journal-entries/**"
  - "src/services/qms/inspections/**"
  - "src/services/qms/capas/**"
  - "src/services/finance/journalEntries/**"
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - scripts/harness/baseline.json
  - REPORT_LINE-B4.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/app/api/qms src/app/api/finance/journal-entries src/services/qms src/services/finance/journalEntries && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/app/api/qms src/app/api/finance src/services/qms src/services/finance && node scripts/harness/api-smoke.mjs && node scripts/harness/kst-guard.mjs
attempt: 1
prior_failure:
  - "(클로드 1차 배치 f687151 에서 겪은 것) t 는 렌더마다 새 함수다 — useCallback/useEffect 의존성에 넣으면 무한 재조회. useRef 로 들고 effect 는 company_code 만 키로"
  - "줄 수 검사는 끝 줄바꿈까지 센다 — wc -l 200 은 201로 잡혀 실패. 199 이하로"
  - "t('새 한글') 을 쓰면 ko·en·ja·zh 4개 json 에 같은 키를 모두 넣어야 i18n 래칫(누락 102)을 안 넘는다. t(`템플릿`) 금지 — t('…{n}…').replace('{n}', v)"
open:
  - none
---

# LINE-B4 — QMS·전표 API 라우트 3개 200줄 분할 (서버 트랜잭션)

포그라운드로만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지.

## 대상 (현재 줄 수)
- `src/app/api/qms/inspections/route.ts (274)`
- `src/app/api/finance/journal-entries/route.ts (254) — 시험 4개`
- `src/app/api/qms/capas/route.ts (243) — 시험 2개`

- **risk high**: 라우트 파일엔 `export async function GET/POST` 와 인증·권한·zod 검사만 남기고, 트랜잭션 본문은 `src/services/...` 로 옮긴다. 트랜잭션 안 읽기→쓰기 순서, `apiError` 사용, 오류 문구를 한 글자도 바꾸지 마라. 옮기기 전후 해당 시험 수가 같아야 한다(REPORT 에 전후 수).

## 공통 규칙 (모든 묶음)
- **동작을 바꾸지 마라.** 화면 문구·오류 메시지·상태코드·Firestore 읽기/쓰기 순서·트랜잭션 경계 그대로. 파일을 나누는 것만 한다.
  - 예외: 나누다가 버그를 발견하면 고치지 말고 REPORT "발견했으나 고치지 않은 것"에 파일:줄과 함께 적는다.
- 분할 방식: 같은 폴더에 `use<이름>.ts`(상태·조회·액션 훅), `<이름><부분>.tsx`(표·폼·모달) 로 뺀다. 기존 파일의 export 이름·경로는 유지한다(호출부 수정 금지).
- 새 파일·나머지 원본 모두 `wc -l` **199줄 이하**.
- 새로 보이는 한글 문구는 `t()` 로 감싸고 4개 언어 json 에 키를 넣는다(이미 t() 인 것은 그대로).
- `companyCode`·`userId`·`createdAt` 식별자 금지(린트 경고 0 규칙) — `company_code` 등.
- 금지: owns 밖 수정, 시험 삭제·skip, 래칫 기준선 올리기, push, 금고 접근, 하위 에이전트.
- 끝나면 `scripts/harness/baseline.json` 의 `maxFilesOver200` 을 line-guard 가 알려준 현재 값으로 **낮춘다**.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"` (제목은 아래). REPORT_<ID>.md 에 파일별 전→후 줄 수, verify 끝 10줄, 발견 사항.

커밋 제목: `refactor(api): LINE-B4 QMS 검사·CAPA·회계전표 라우트의 검증·트랜잭션 본문을 services 로 분리(응답·상태코드·트랜잭션 그대로)`
