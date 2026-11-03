---
intent: UX-7 — 회색 계열 색상 통일 기준 정하기 (결정 문서만)
risk: low
owns:
  - "docs/design/ui-tokens/GRAY.md"
  - REPORT_UX-7.md
verify: test -f docs/design/ui-tokens/GRAY.md
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — useEffect/useCallback 의존성에 넣지 마라(무한 재조회). 필요하면 useRef"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "새 t('한글') 키는 ko.json 에만 넣는다(en·ja·zh 번역은 맨 마지막 I18N-FINAL 에서 한 번에 — 사장님 지시 2026-11-03). t(`템플릿`) 금지 → t('…{n}…').replace('{n}', v)"
  - "i18n 검사기는 .tsx 의 정규식 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 새 .tsx 에서 '=> void;' 바로 뒤에 한글 주석 금지(interface 위로)"
  - "companyCode·userId·createdAt·updatedAt 식별자는 린트 경고(경고 0 규칙)"
open:
  - none
---

# UX-7 — 회색 계열 색상 통일 기준 정하기 (결정 문서만)

## 왜
화면 파일 257개가 gray·slate·zinc·neutral·stone 중 2종 이상을 섞어 쓴다. 같은 화면 안에서도 회색 톤이 달라 보인다.

## 할 일 (코드 수정 없음)
- `grep -rhoE "(bg|text|border)-(gray|slate|zinc|neutral|stone)-[0-9]+" src --include=*.tsx | sort | uniq -c | sort -rn` 결과를 표로.
- `tailwind.config.js`·`src/components/ui/*`·`src/components/ui/tokens.test.ts` 의 기존 토큰을 확인.
- 어떤 계열 하나로 통일할지 **추천안 1개 + 이유**와 대응표(gray-200→neutral-200 …)를 `docs/design/ui-tokens/GRAY.md` 에 쓴다.
- 실제 치환은 사장님이 이 문서를 승인한 뒤 별도 계약(UX-7b)으로 한다.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `docs(ui): UX-7 회색 계열 통일 기준안`
