---
intent: TI-TOKEN-1 — 세금계산서 발행 토큰 차감(성공 시만·멱등·잔액 부족 안내)
risk: high
owns:
  - "src/lib/finance/taxInvoice/**"
  - "src/app/api/finance/tax*/**"
  - "src/services/finance/taxInvoice/**"
  - "src/services/tokens/tokenConsumers.ts"
  - "src/lib/billing/pricingDefaults.ts"
  - "src/app/[lang]/finance/tax-finance/**"
  - "apps/admin/src/components/settings/AdminPricingSection.tsx"
  - src/locales/ko.json
  - REPORT_TI-TOKEN-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/finance/taxInvoice src/app/api/finance src/services/finance src/services/tokens && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/lib/finance src/app/api/finance src/services/tokens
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

# TI-TOKEN-1 — 세금계산서 발행 토큰 차감(성공 시만·멱등·잔액 부족 안내)

## 할 일 (SPEC §6·§7) — 선행 TI-3(발행 흐름 연결 — wip 패치 적용분)
1. 요금 기본값 상수(`pricingDefaults.ts`: hometax 40,000·bank 7,000·tax_invoice 200토큰) + 요금표 읽기.
2. 발행 성공 시 `consumeTokens`(멱등 키), 발행 전 잔액 확인·409 안내, 실패·수동 대기 차감 0.
3. 관리자 요금표에 3개 값 입력칸 + 원화 환산(정가·최대 할인) + 원가 미만 경고.
4. 시험: 성공 1회 차감, 같은 요청 재시도 차감 1회, 실패 0, 잔액 부족 409, 수정 발행 차감, 취소 환원 0.

## 공통
- `design:` 4문서 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지. 키 없으면 가짜 성공 금지(PROVIDER_NOT_CONFIGURED).
- M 배치 완료 조건: verify exit 0 + FLOW 핵심 경로 스크린샷(키 없음 경로 + 목 응답 경로).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(tax): TI-TOKEN-1 세금계산서 발행 토큰 차감(기본 200토큰·관리자 조정·성공 시만·멱등)`
