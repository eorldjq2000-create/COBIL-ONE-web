---
intent: ADM-F7a — 법정 요율 상수 조사·중복 통합(동작 동일)
risk: high
owns:
  - "src/lib/payroll/**"
  - "src/lib/insuranceCalculator.ts"
  - "src/lib/hr/insurance/**"
  - "src/lib/hr/yearEnd/**"
  - "src/lib/hr/payrollEngine*.ts"
  - "docs/design/admin/statutory-rates/INVENTORY.md"
  - REPORT_ADM-F7a.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx vitest run src/lib/payroll src/lib/hr src/services/hr && node scripts/harness/line-guard.mjs
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/statutory-rates/
---

# ADM-F7a — 법정 요율 상수 조사·중복 통합(동작 동일)

## 할 일 (SPEC §1)
1. 모든 요율·표 상수 목록 → `docs/design/admin/statutory-rates/INVENTORY.md`(파일·상수·값·적용일·사용 함수).
2. 같은 요율이 두 곳 이상이면 한 곳(`src/lib/payroll/statutoryRates.ts`)으로 모으고 나머지는 import. **계산 결과 1원도 바뀌면 안 된다** — 변경 전 시험 출력과 변경 후 동일(시험 수 유지).
3. 급여 계산 함수에 기준일 인자 경로가 있는지 확인(없으면 다음 계약 F7b 에서).

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `refactor(payroll): ADM-F7a 법정 요율·세액표 상수 목록화와 중복 통합(계산 결과 동일)`
