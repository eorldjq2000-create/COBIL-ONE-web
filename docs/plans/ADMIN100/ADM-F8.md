---
intent: ADM-F8 — AI 정책 편집 + 원자적 한도 검사
risk: high
owns:
  - "src/lib/ai/dailyCap.ts"
  - "src/lib/ai/dailyCap*.test.ts"
  - "src/lib/ai/aiPolicy.ts"
  - "src/app/api/ai/advanced/route.ts"
  - "src/app/api/summarize/route.ts"
  - "src/app/api/ai/scrape/route.ts"
  - "apps/admin/src/app/api/admin/companies/[code]/ai-policy/**"
  - "apps/admin/src/app/api/admin/ai-policy-defaults/**"
  - "apps/admin/src/components/companies/**"
  - REPORT_ADM-F8.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/ai-policy/
---

# ADM-F8 — AI 정책 편집 + 원자적 한도 검사

## 할 일 (SPEC §1~§4)
1. `dailyCap.ts` 를 트랜잭션 예약 차감 + 정산으로, 정책 읽기 실패 시 429 `AI_POLICY_UNAVAILABLE`. 동시 10건 시험(엄격 tx 목 `src/lib/billing/testing/strictTx.ts`).
2. 입력 길이·허용 모델 검사(413/403 코드).
3. 관리자 회사별 정책 카드·전역 기본값.
- fail-closed 는 설계 기본 — 사장님이 fail-open 을 원하면 open.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(ai): ADM-F8 AI 사용 정책 편집 — 원자적 일일 한도(동시 초과 0)·입력 상한·허용 모델·관리자 화면`
