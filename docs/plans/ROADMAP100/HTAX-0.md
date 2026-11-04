---
intent: HTAX-0 — 부가세 엑셀 저장 결함 수정(zod 검증 없음·재업로드 중복 누적)
risk: medium
owns:
  - "src/app/api/finance/vat/route.ts"
  - "src/app/api/finance/vat/*.test.ts"
  - "src/lib/finance/vat/**"
  - REPORT_HTAX-0.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts --max-warnings 0 src/app/api/finance/vat src/lib/finance/vat && node scripts/harness/line-guard.mjs && npx vitest run src/app/api/finance/vat src/lib/finance
attempt: 1
prior_failure:
  - "기존 시험 route.test.ts·route.private.test.ts 의 verifyUser 목에 uid·role 주입이 빠진 이력(REPORT_TI-S1) — 시험 고칠 때 확인"
open:
  - none
design:
  - docs/design/hometax-vat/
---

# HTAX-0 — 부가세 엑셀 저장 결함 수정
## 할 일 (SPEC §1)
1. `SAVE_ITEMS` 항목 zod(strict, 최대 2,000행) — 순수 스키마 `src/lib/finance/vat/vatItemSchema.ts`.
2. 결정적 문서 id(승인번호 또는 해시+seq) + 이미 있으면 건너뜀(트랜잭션 또는 `create()` 실패 무시) → 응답 `{inserted, duplicates}`. 화면이 `count` 를 읽으면 호환 위해 `count=inserted` 유지.
3. 시험: 알 수 없는 키 400, 2,001행 400, 같은 파일 두 번 → 두 번째 inserted 0, 같은 파일 안 같은 행 2개 → 2건.
## 공통
포그라운드만, push 금지, owns 밖 수정 금지. 커밋 `git -c core.hooksPath=/dev/null commit -m "fix(vat): HTAX-0 부가세 엑셀 저장 입력 검증(zod)·재업로드 중복 방지(결정적 id)"`, REPORT_HTAX-0.md.
