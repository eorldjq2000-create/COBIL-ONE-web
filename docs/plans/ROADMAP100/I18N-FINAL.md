---
intent: I18N-FINAL — [맨 마지막] 번역 최종 검수 — 하드코딩 한글 t() 전환 + en·ja·zh 번역 채우기 + 번역 오염 스크립트 수정
risk: low
owns:
  - "scripts/sync_i18n_keys.js"
  - "src/locales/*.json"
  - "<폴더 단위 .tsx>"
  - "scripts/harness/baseline.json"
  - REPORT_I18N-FINAL.md
verify: node scripts/check_i18n.js && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npm run lint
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

# I18N-FINAL — [맨 마지막] 번역 최종 검수 — 하드코딩 한글 t() 전환 + en·ja·zh 번역 채우기 + 번역 오염 스크립트 수정

## 언제
**다른 모든 계약이 끝난 뒤 마지막에 한 번.** (사장님 지시 2026-11-03: 작업 중 문구가 바뀌면 번역을 또 해야 하므로 번역은 마지막에 검수)

## 근거 (클로드 실측 2026-11-03)
- 화면 하드코딩 한글 581건(i18n 래칫).
- **en·ja·zh 값 중 약 860개씩이 한국어 원문 그대로**(en 856/8638, ja 864/8612, zh 860/8610). 원인: `scripts/sync_i18n_keys.js:56-60` 이 누락 키를 `en[key] = key` 처럼 **한국어 키 자체로 채운다**(금고 다음작업일정 2026-08-19 6차에 이미 발견, 미수정).

## 할 일 (순서대로, 여러 번 나눠 실행 가능)
1. `sync_i18n_keys.js`: en·ja·zh 에 한국어를 넣지 않게 — 누락 키는 별도 `scripts/i18n/missing-<lang>.json` 목록으로만 내보낸다.
2. 오염 값 찾기: 세 파일에서 값에 한글이 있는 키 목록(중첩 객체 포함)을 언어별로 뽑아 REPORT 에 건수.
3. 하드코딩 한글: check_i18n.js 와 같은 정규식으로 폴더별 건수 표 → 많은 폴더부터 `t()` 전환(문구 그대로). 인쇄 법정 양식(견적서·거래명세표·계약서 A4)은 한글 유지.
4. 번역: 위 1~3에서 나온 키 전부를 en·ja·zh 로 번역(ERP 표준 용어, 금고 `QMS/CRM 4개국어 용어집` 이 있으면 그 용어 우선). 고유명사·법령명은 원문 병기.
5. `baseline.json` 의 `maxHardcodedKoreanJsx`·`maxMissingI18nKeys` 를 새 값으로 낮춘다. 가능하면 "en·ja·zh 값에 한글 0" 검사를 `check_i18n.js` 에 추가(새 래칫).

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(i18n): I18N-FINAL 하드코딩 한글 t() 전환·en/ja/zh 번역 채움·한국어로 오염시키던 sync 스크립트 수정`
