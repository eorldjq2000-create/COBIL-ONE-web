---
intent: CORE-D — 두 앱 공통 코드 통합 방식 결정 문서
risk: low
owns:
  - "docs/design/cobil-core/DECISION.md"
  - REPORT_CORE-D.md
verify: test -f docs/design/cobil-core/DECISION.md
attempt: 1
prior_failure:
  - "18개 병렬 하네스·next build 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "firestore.rules·firestore.indexes.json·usagePricingLimits.ts 는 MY-DB 사본과 같아야 한다(parity 게이트). 한쪽만 고치지 마라"
open:
  - none
---

# CORE-D — 두 앱 공통 코드 통합 방식 결정 문서

## 근거
같은 경로 파일 35개 중 28개가 두 앱에서 서로 달라짐(클로드 cmp): `lib/{api-auth,rateLimit,kst,auditLogger,firebase-admin,billing/billingPolicy,usage/usagePricingLimits,exportCsv,webllm}.ts`, `contexts/{AuthContext,FeatureFlagContext}.tsx`, `components/{MainLayout,Sidebar,CommandPalette,MessengerWidget,FAQChatbot,NoticeBanner,SecurityWrapper}.tsx`, `app/api/{health,auth/logout,portone/webhook}/route.ts`, `app/layout.tsx` 등.
`billingPolicy.ts` 는 이름만 같고 내용이 다르다(고객앱: 갱신 리드·재시도·사전통지 / 관리자: SLA 등급) — 같은 Firestore 문서를 읽는다면 스키마 충돌 위험.

## 할 일 (코드 수정 없음)
1. 28개를 diff 해서 "반드시 같아야 함(같은 Firestore 문서·규칙·요금을 다룸)" / "앱별로 달라도 됨(화면)" / "이름만 같은 다른 것(이름 바꾸기)" 3분류 표.
2. README §3 의 A(공통 패키지)·B(단일 원본+동기화)·C(현행+parity 확대) 비교와 **추천 1개**.
3. 결제 웹훅: 두 앱 `portone/webhook` 차이 요약 + "어느 쪽을 남길지는 포트원 콘솔 등록 URL 로 결정(사장님 Q-4)" 명시.

## 공통
- **실행 위치: COBIL-admin 저장소.** 이 파일을 COBIL-admin 의 `PLAN.md` 로 복사해 실행.
- 포그라운드만. 하위 에이전트 금지. push·배포 금지(사장님 확인 후). owns 밖 수정 금지.
- 래칫(`scripts/harness/baseline.json`)은 낮추기만.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md 에 수정 파일·verify 끝 10줄·못 한 것·발견했으나 안 고친 것.

커밋 제목: `docs(core): CORE-D 두 앱 공통 코드 28개 분류와 통합 방식 추천`
