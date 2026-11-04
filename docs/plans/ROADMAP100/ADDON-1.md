---
intent: ADDON-1 — 연동 부가 옵션 요금·게이트·팝빌 정액제 맞추기(서버)
risk: high
owns:
  - "src/lib/subscription/moduleCatalog*"
  - "src/lib/billing/**"
  - "src/lib/addons/**"
  - "src/services/billing/**"
  - "src/lib/finance/taxInvoice/flatRate*"
  - "apps/admin/src/components/settings/AdminPricingSection.tsx"
  - "apps/admin/src/app/api/admin/pricing/**"
  - src/locales/ko.json
  - REPORT_ADDON-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/subscription src/lib/billing src/lib/addons src/services/billing && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/lib/subscription src/lib/billing src/lib/addons src/services/billing
attempt: 1
prior_failure:
  - "비밀번호·인증서 비밀번호는 저장 0 — CODEF 공개키 RSA 암호화 후 전송만(카드와 같음). 로그에 계좌번호는 끝 4자리"
  - "외부 HTTP 는 시험에서 global.fetch 목 — 실제 호출 0회"
  - "새 문구 키는 ko.json 에만(D3) / 파일 wc -l 199 이하 / ₩ 금지"
open:
  - none
design:
  - docs/design/integration-addons/
---

# ADDON-1 — 연동 부가 옵션 요금·게이트·팝빌 정액제 맞추기(서버)

## 할 일 (SPEC §1~§3·§5) — 결제 규칙 엄수, 기존 모듈 금액 회귀 0
카탈로그 2항목(kind ADDON, qty), 갱신·일할·활성화에 qty, `requireAddon`, 결제 확정 후 팝빌 정액제 등록·해지(공급자 추상화 + 목), 관리자 요금표에 옵션 가격·원가 참고.

## 공통
- `design:` 4문서 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지. 키 없으면 가짜 성공 금지(PROVIDER_NOT_CONFIGURED).
- M 배치 완료 조건: verify exit 0 + FLOW 핵심 경로 스크린샷(키 없음 경로 + 목 응답 경로).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(billing): ADDON-1 연동 부가 옵션(홈택스·은행 계좌) 요금·게이트·팝빌 정액제 동기화`
