---
intent: PORTAL-0 — 고객 조회 포털 설계서를 저장소로 가져오기 (사장님 PC → docs/design)
risk: low
owns:
  - "docs/design/customer-portal/**"
  - REPORT_PORTAL-0.md
verify: ls docs/design/customer-portal/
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

# PORTAL-0 — 고객 조회 포털 설계서를 저장소로 가져오기 (사장님 PC → docs/design)

## 왜
고객 조회 포털 서버 API(`src/app/api/portal/*`, P-1~P-8·P-12)는 완료, **고객 화면 0개**, 메뉴 `sales?tab=portal` 은 disabled.
화면 설계 원본은 사장님 PC `A:/안티그래비티/코빌원/_next/design/고객조회포털/`(기능명세.md 등)에만 있어 클라우드 세션이 못 본다.

## 할 일 (안티 — 로컬에서)
1. 위 폴더 전체를 `docs/design/customer-portal/` 로 복사(파일명 그대로). 비밀값·실제 고객 정보가 들어 있으면 그 줄은 빼고 REPORT 에 적는다.
2. 4문서(PRD·SPEC·FLOW·WIREFRAME) 중 없는 것이 있으면 목록만 REPORT(지어내지 마라).
3. 커밋 후 클로드가 화면 계약(PORTAL-UI-1~n)을 쓴다.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `docs(design): PORTAL-0 고객 조회 포털 설계서 저장소 반입`
