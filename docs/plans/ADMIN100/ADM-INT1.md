---
intent: ADM-INT1 — 연동 키·스위치 통합 관리 화면 (팝빌 화면 연결 포함)
risk: high
owns:
  - "src/app/system-api/**"
  - "src/components/system/**"
  - "src/hooks/useSystemApi.ts"
  - "src/hooks/system/**"
  - "src/app/api/admin/system-config/**"
  - "src/app/api/admin/feature-flags/**"
  - "src/app/api/admin/companies/[code]/**"
  - "src/components/companies/CompanyApiConfigTab.tsx"
  - "docs/design/integration-center/PRD.md"
  - "docs/design/integration-center/SPEC.md"
  - REPORT_ADM-INT1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "18개 병렬 하네스·next build 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "firestore.rules·firestore.indexes.json·usagePricingLimits.ts 는 MY-DB 사본과 같아야 한다(parity 게이트). 한쪽만 고치지 마라"
open:
  - none
---

# ADM-INT1 — 연동 키·스위치 통합 관리 화면 (팝빌 화면 연결 포함)

## 왜
사장님 계획: 외부 키는 **나중에 관리자 화면에서 넣으면 고객앱이 바로 동작**. 그런데 관리자 화면에서 넣을 수 없는 것이 있다.

## 근거 (클로드 대조 — 고객앱이 읽는 설정 vs 관리자 코드)
| 설정 | 고객앱 읽는 곳 | 관리자 |
|---|---|---|
| 팝빌 자격증명·상태·웹훅 켜기·토큰 교체 | `src/lib/finance/taxInvoice/providerFactory.server.ts` 등 | **API 4개 있음, 화면 호출 0건** |
| `isTradeDocReady`(전역 `system_config/global_apis`), `tradeDocPilot`(회사 문서) | `src/lib/trade/tradeAccess.ts:57,66` | **0건** |
| DeepL 번역 키 | 고객앱 번역 기능(grep `deepl`) | 0건 |
| 기상청(KMA) 키 | `src/app/api/finance/weather/route.ts:54-56` | 0건 |
| `auto_ai_report_enabled` | 고객앱 grep | 0건 |
| EDI 중계 `edi_relay_enabled/url/hmac_secret/allowed_hosts` | `src/services/scm/edi/outboundSend.ts:79-97` | 있음(4파일) — 화면 노출 여부 확인 |
| CODEF·Gemini·OpenAI·Upstage | 각 lib | 있음 — 필드명 일치 확인 |

## 할 일
1. 먼저 `docs/design/integration-center/PRD.md`·`SPEC.md`(관리자 전용 화면이라 2문서): 위 표 전부를 **고객앱 필드명 그대로** 정리(고객앱 저장소 `/home/user/MY-DB` 또는 로컬 `../MY-DB` 에서 grep 으로 실제 필드명 확인). 값 저장 위치·암호화 여부(비밀키는 기존 암호화 방식 재사용)·마스킹 표시·감사로그.
2. `system-api` 화면(현재 719줄 — 이 계약에서 같이 분할해 199줄 이하로)에 섹션 추가: **세금계산서(팝빌)** — 4개 API 연결, **무역서류** — 전역 스위치 + 회사별 파일럿(회사 상세 `CompanyApiConfigTab` 에), **번역(DeepL)·날씨(기상청)·AI 자동 리포트** 키/스위치.
3. 각 키 옆 "연결 테스트" 버튼은 서버 라우트가 이미 있으면 연결, 없으면 버튼 없이 상태만(새 외부 호출 라우트는 만들지 않는다 — 별도 F3).
4. 비밀값은 응답·로그·REPORT 에 절대 원문 금지(마지막 4자리만).
5. 시험: 각 저장 라우트 권한(슈퍼관리자만)·마스킹·감사로그.

## 공통
- **실행 위치: COBIL-admin 저장소.** 이 파일을 COBIL-admin 의 `PLAN.md` 로 복사해 실행.
- 포그라운드만. 하위 에이전트 금지. push·배포 금지(사장님 확인 후). owns 밖 수정 금지.
- 래칫(`scripts/harness/baseline.json`)은 낮추기만.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md 에 수정 파일·verify 끝 10줄·못 한 것·발견했으나 안 고친 것.

커밋 제목: `feat(admin): ADM-INT1 연동 키·스위치 통합 화면 — 팝빌 4 API 화면 연결, 무역서류 전역/회사 스위치, DeepL·기상청·AI 리포트 키`
