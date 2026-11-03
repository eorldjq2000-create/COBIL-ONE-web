---
intent: UX-6 — 화면 하드코딩 한글 581건을 구역별로 t() 전환 (여러 번 나눠 실행)
risk: low
owns:
  - "<실행 시 아래 '이번 묶음' 폴더 하나>"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "scripts/harness/baseline.json"
  - REPORT_UX-6.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 <이번 묶음 폴더> && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run <이번 묶음 폴더>
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — useEffect/useCallback 의존성에 넣지 마라(무한 재조회). 필요하면 useRef"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "새 t('한글') 키는 ko·en·ja·zh 4개 json 모두에 넣는다. t(`템플릿`) 금지 → t('…{n}…').replace('{n}', v)"
  - "i18n 검사기는 .tsx 의 정규식 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 새 .tsx 에서 '=> void;' 바로 뒤에 한글 주석 금지(interface 위로)"
  - "companyCode·userId·createdAt·updatedAt 식별자는 린트 경고(경고 0 규칙)"
open:
  - none
---

# UX-6 — 화면 하드코딩 한글 581건을 구역별로 t() 전환 (여러 번 나눠 실행)

## 왜
`node scripts/check_i18n.js` 기준 화면에 직접 쓴 한글이 581건(래칫). 영어·일본어·중국어 사용자는 이 부분이 한글로 보인다.

## 실행 방식 — 한 번에 한 폴더
1. 착수 전 폴더별 건수 표를 만든다:
   `node -e` 로 check_i18n.js 와 같은 3개 정규식(`>\s*[^<{]*[가-힣]`, 속성 aria-label/placeholder/title/alt 한글, `{\s*["'][^"']*[가-힣]`)을 .tsx 파일별로 세서 **많은 폴더 순**으로 REPORT 에 표.
2. 이번 실행에선 표의 **맨 위 폴더 하나**만 처리(owns 와 verify 의 `<이번 묶음 폴더>` 를 그 경로로 바꿔 적는다).
3. 한글 문구를 `t('같은 한글')` 로 감싸고 4개 언어 json 에 키를 넣는다(영·일·중 번역은 자연스럽게, 업계 용어는 ERP 표준어).
4. 끝나면 baseline.json 의 `maxHardcodedKoreanJsx` 를 새 값으로 낮춘다.
- 문구 내용은 바꾸지 마라. 변수 섞인 문구는 `{n}` 치환.
- 인쇄 양식(견적서·거래명세표·계약서 A4)은 이번 대상 아님 — 한국 법정 양식이라 한글 유지.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(i18n): UX-6 <폴더> 화면 하드코딩 한글을 t() 로 전환(4개 언어 키 추가)`
