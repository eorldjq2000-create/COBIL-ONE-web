# ADMIN100 — 관리자 앱(COBIL-admin) 검수 결과·계획 (2026-11-03 클로드)

> 관리자 저장소는 이 클라우드 세션에서 읽기 전용이라 계약서를 여기(MY-DB)에 둔다. **안티는 COBIL-admin 폴더에서** 해당 파일을 `PLAN.md` 로 복사해 실행한다.
> 근거: `/home/user/cobil-admin` @5a49cee 정적 조사 + 금고 `01_COBIL-ONE/코빌원_전체검수_20261022.md` §3.

## 1. 검수 요약
| 구분 | 결과 |
|---|---|
| 규모 | 화면 21개, API 53개, 시험 123개, ts/tsx 362개 |
| **보안(긴급)** | **Next.js 16.3.8 — 이미지 최적화 원격 코드 실행(critical) 등 고객앱에서 고친 취약점이 그대로.** 고객앱은 16.4.4 로 올림(f687151) |
| 하네스 | 게이트 9개(typecheck·line-guard·audit·test·coverage·build·rules/indexes parity·kst). **lint·시크릿·오류 원문 노출 검사 없음** |
| 200줄 | 초과 24개(기준선 26). 최대 `hooks/useSystemApi.ts` 720줄, `app/system-api/page.tsx` 719줄 |
| **키 입력 막힘** | 팝빌 API 4개(`admin/popbill/{credentials,status,webhook-enabled,webhook-token/rotate}`) **화면 호출 0건** → 사장님 계획("키는 관리자에서 넣는다")이 팝빌에서 막힘 |
| 켤 수 없는 스위치 | 무역서류 `isTradeDocReady`(전역)·`tradeDocPilot`(회사), DeepL 번역 키, 기상청 키, `auto_ai_report_enabled` — 관리자 앱 코드 0건(Firestore 콘솔로만 가능) |
| 죽은 복사본 | `components/inventory/{AddItemForm,MoveItemsModal}.tsx`, `hooks/useItemTable.ts`(415줄) — 사용처 0 |
| 두 앱 중복 | 같은 경로 파일 35개 중 **28개가 서로 달라짐**: `lib/{api-auth,rateLimit,kst,auditLogger,firebase-admin,billing/billingPolicy,usage/usagePricingLimits,exportCsv}.ts`, `contexts/{AuthContext,FeatureFlagContext}`, `app/api/portone/webhook`(**결제 웹훅이 두 앱에 다 있음**) 등 |

## 2. 실행 순서
| 순서 | 계약 | 내용 | 위험 |
|---|---|---|---|
| **0** | `ADM-SEC1` | `npm audit fix`(비파괴) — Next 16.4.x 등. **오늘 바로** | high |
| 1 | `ADM-H1` | 하네스에 lint·secret·error-leak 게이트 추가(고객앱 스크립트 이식) | medium |
| 1 | `ADM-INT1` | **연동 키·스위치 통합 화면** — 팝빌 4 API 화면 연결 + 무역서류 플래그 + DeepL·기상청 키 + AI 정책 + 연결 테스트 | high |
| 1 | `ADM-DEAD1` | 죽은 복사본 3개 삭제 | low |
| 2 | `ADM-L200` | 200줄 초과 24개 분할(MY-DB LINE200 과 같은 방식, 3~4묶음) | low~high |
| 2 | `CORE-D` | 두 앱 공통 코드 통합 설계(결정 문서) — §3 | — |
| 3 | `ADM-FEAT` | 있으면 좋은 관리자 기능 — §4 에서 사장님이 고른 것부터 설계 4문서(관리자 전용 화면은 PRD·SPEC 2문서로 충분) | — |

## 3. 통합할 것 (CORE-D 결정 문서에서 다룸)
**지금 구조:** 두 앱이 Firestore `my-db-e82f3` 를 같이 쓰면서 규칙·인덱스·요금표·공통 lib 를 **복사**해서 쓴다. 그래서 parity 게이트 3개(rules·indexes·usage-limits)가 필요했고, 그래도 28개 파일이 이미 어긋났다.
| 안 | 내용 | 장단점 |
|---|---|---|
| A. 공통 패키지(npm workspace / 모노레포) | `packages/cobil-core` 에 rules·indexes·usagePricingLimits·kst·api-auth 공통부·rateLimit·auditLogger·billing 스키마·Firestore 타입 | 근본 해결, 배포 파이프라인 변경 필요(Vercel 2 프로젝트 → 모노레포 루트 설정) |
| B. 단일 원본 + 동기화 스크립트 | MY-DB 를 원본으로, admin 은 `scripts/sync-core.mjs` 로 복사 + parity 게이트를 "전 파일 해시 일치" 로 확장 | 변경 적음, 복사 구조는 그대로 |
| C. 현행 유지 + parity 대상만 확대 | 28개 중 공통이어야 할 것만 목록화해 parity 검사 | 가장 쉬움, 어긋남이 계속 생김 |
- **클로드 추천: B 로 시작 → 안정되면 A.** 먼저 28개를 "반드시 같아야 함 / 앱별로 달라도 됨"으로 분류.
- **결제 웹훅 단일화(SEC12 G4 와 연결):** 포트원 콘솔에 등록된 URL 하나만 진짜 수신처. 다른 앱의 `portone/webhook` 은 410 또는 삭제. **사장님 확인(Q-4) 필요.**

## 4. 있으면 좋은 관리자 기능 (클로드 제안 — 고르시면 설계)
| # | 기능 | 왜 | 기존 연결점 | 규모 |
|---|---|---|---|---|
| F1 | **고객사 360 화면** — 한 회사의 구독·사용량·결제·환불·티켓·오류·접속기록·연동 상태를 한 화면 | 고객 문의 대응 시간을 크게 줄임. 지금은 화면 6~7개를 돌아다녀야 함 | companies·payments·support-tickets·usage-pricing·admin-logs | M |
| F2 | **매출 대시보드** — 월 반복매출(MRR)·연 환산(ARR)·이탈률·체험→유료 전환율·미수·모듈별 매출 | 지금 대시보드에 매출 지표 없음(코드 0건) | payments·subscriptions | M |
| F3 | **연동 상태 점검판** — 팝빌·CODEF·EDI 중계·택배·AI 키별 "연결 테스트" 버튼과 최근 실패 | 키 넣은 뒤 진짜 되는지 관리자 화면에서 바로 확인 | ADM-INT1 과 같이 | S |
| F4 | **크론·배치 모니터** — 고객앱 크론 20여 개의 마지막 실행·실패·소요 | 금고: 크론 실패를 로그로만 확인. DLQ 화면은 있으나 크론 상태는 없음 | `vercel.json` crons, DLQ | S |
| F5 | **개인정보 요구 처리함** — 열람·정정·삭제·처리정지 요구 접수·기한(10일) 관리, DPA 사본 발급 | DPA 제9조 의무. 고객앱에 `purge-expired-sar` 크론은 있으나 관리 화면 없음 | DPA, SAR 크론 | M |
| F6 | **고객 대신 보기(읽기 전용)** — 고객 동의 토큰 + 감사로그 + 시간 제한 | 문의 재현. 쓰기 금지·자동 만료 필수 | MFA·감사로그 | M (보안 high) |
| F7 | **법정 요율표 관리** — 4대보험·간이세액표·최저임금을 연 1회 관리자에서 갱신 | 금고 검수: 요율·세액표 하드코딩(2026-07 한 줄, 2024-02판 한 벌) | 고객앱 급여 lib | M |
| F8 | **AI 사용 정책 편집** — 회사별 일일 한도·모델·입력 길이 상한 | 금고 검수: 한도 편집 UI 없음, 한도 검사 fail-open | `Settings/ai_policy` | S |
| F9 | **공지·점검 예약** — 점검 모드 예약 시작/종료, 고객앱 상단 배너 미리보기 | 점검 버튼은 있음 — 예약·미리보기 없음 | MaintenanceToggleButton, system-notices | S |
| F10 | **백업·복구 기록** — 매일 백업 결과, 분기 복구 연습 체크리스트 | DPA 부속서 3 "분기 복구 연습" 증빙 | backups | S |
| F11 | **쿠폰·프로모션 코드 / 추천인** | 영업 도구 | pricing | M |
| F12 | **데모 회사 원클릭 생성·초기화** | 영업 시연. `isDemoMode` 는 회사 문서에만(2026-10-07 결정) | create-company | S |
| F13 | **구독료 세금계산서 발행** — 코빌이 고객사에 발행(팝빌 같은 계약 재사용) | 지금 구독료 증빙 발행 경로 확인 안 됨 | 팝빌 | M |
