---
intent: HTAX-D — 홈택스 부가세 자료 자동연동 설계 4문서
risk: low
owns:
  - "docs/design/hometax-vat/PRD.md"
  - "docs/design/hometax-vat/SPEC.md"
  - "docs/design/hometax-vat/FLOW.md"
  - "docs/design/hometax-vat/WIREFRAME.md"
  - REPORT_HTAX-D.md
verify: ls docs/design/hometax-vat/PRD.md docs/design/hometax-vat/SPEC.md docs/design/hometax-vat/FLOW.md docs/design/hometax-vat/WIREFRAME.md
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

# HTAX-D — 홈택스 부가세 자료 자동연동 설계 4문서

## 이 계약은 **설계 4문서만** 쓴다 (코드 수정 금지)
handoff 규칙 0-1: 새 화면·새 컬렉션이 생기는 M 기능은 4문서(PRD·SPEC·FLOW·WIREFRAME)가 먼저다. 클로드가 이 4문서를 검수(REVIEW.md)한 뒤 구현 계약을 따로 낸다.

**본보기:** `docs/design/card-scraping/` 의 4문서 형식·깊이를 그대로 따른다(절 구성, 표, 상태 전이, 오류 코드, 권한, 화면 상태별 문구).

## 근거 (클로드 조사)
- 부가세 화면 `src/app/[lang]/finance/vat/components/VatConfigCard.tsx` 에 공급자 선택지 `POPBILL | HOMETAX_DIRECT | CARD_SCRAPING` 이 있으나 **구현은 엑셀 합계표 업로드만**(`src/lib/finance/vatParser.ts`, `src/app/api/finance/vat/route.ts`). `VatStatusBanner` 가 "홈택스 자동 연동 준비 중 — 지금은 합계표 엑셀 업로드로 반영됩니다".
- 홈택스 직접 연동은 공동·금융인증서가 필요 → 현실적인 경로는 **CODEF 홈택스 상품**(카드와 같은 계약·키 체계) 또는 **팝빌 홈택스 수집**(세금계산서와 같은 계약). 두 안을 PRD 에 비교하고 추천 1개(키 하나로 끝나는 쪽).
- 수집 대상: 매출·매입 세금계산서 합계, 카드 매입, 현금영수증 — 기존 엑셀 업로드 결과와 **같은 문서 구조**로 들어가야 한다(vatParser 출력 형식 기준).
- `CARD_SCRAPING` 선택지는 이미 CODEF 카드가 있으므로 "카드 매입은 카드 연동 데이터를 쓴다" 로 정리하는 안을 포함.

## 4문서에 반드시 들어갈 것
- PRD: 왜(사장님 지시 2026-11-03 "키는 관리자에서 나중에 넣는다 → 코드는 키만 넣으면 바로 동작"), 사용자, 범위/범위 밖, 성공 기준
- SPEC: 데이터 모델(컬렉션·필드·인덱스·규칙 변경 필요 목록 — **firestore.rules 는 COBIL-admin 사본과 같아야 하므로 변경은 목록만**), API 계약(요청·응답·오류 코드), 관리자 키 위치(`system_config/global_apis` 의 필드명), 키 없을 때 동작(`PROVIDER_NOT_CONFIGURED` + 수동 대체 안내), 레이트리밋·멱등·감사로그
- FLOW: 핵심 경로 1개 단계별(연결 → 동의 → 첫 수집 → 결과 확인 → 재수집 → 연결 해제), 실패 경로
- WIREFRAME: 화면별 ASCII 와이어프레임 + 상태(빈/로딩/오류/키 없음/연결됨) 문구 전부(한국어, t() 키가 될 문장)

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `docs(design): HTAX-D 홈택스 부가세 자료 자동연동 설계 4문서`
