---
intent: DOC-1 — ERP_ROADMAP.md 를 실제 코드 기준으로 다시 집계
risk: low
owns:
  - "ERP_ROADMAP.md"
  - REPORT_DOC-1.md
verify: test -f ERP_ROADMAP.md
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

# DOC-1 — ERP_ROADMAP.md 를 실제 코드 기준으로 다시 집계

## 왜
`ERP_ROADMAP.md` 는 "96개 중 23개 완료, 24%" 에 멈춰 있다. 실제로는 견적·출하·반품·입고·검수·생산계획(MPS)·공정(라우팅)·작업실적·설비·재고실사·품질검사·부적합(NCR)·클레임·매출채권·자금·예산·고정자산·부가세·경비정산·인사평가·채용·교육·차량·계약·WBS·공수·수출(무역)·신용장·선적·환율·조직도·경영지표·매출분석·손익(재무제표)·ABC·MRP·MPS·성적서(COA)·교대 등이 이미 있다.

## 할 일
- 96개 모듈 각각에 대해 **화면 경로**(`src/app/[lang]/**/page.tsx` 또는 `[[...slug]]` 탭)와 **API 경로**(`src/app/api/**`)를 찾아 표의 "세부 구현 설명"에 적고 상태를 🟢 완료 / 🟡 부분(무엇이 없는지) / ⚪ 대기 로.
- 클로드 사전 판정(확인 후 반영): 대기 = 외주관리·외주정산·AS관리·서비스·렌탈(자산 대여만 일부)·리스·표준원가·실제원가·수요예측·CRP·도면·ECO·시리얼·POS·쇼핑몰·샘플·인증관리·환경안전·산업안전·원천세(신고)·문서관리·헬프데스크(문의만)·수입·통관(외부 API 조회만).
- 맨 위 요약(총 모듈·완료·부분·대기·진행률)을 새로 계산. 기존 문서 하단의 `*연관 허브: [[ERP_로드맵]]*` 줄 유지.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `docs: DOC-1 ERP_ROADMAP 실제 코드 기준 재집계(화면·API 경로 근거)`
