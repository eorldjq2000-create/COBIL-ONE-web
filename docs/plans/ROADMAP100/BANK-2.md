---
intent: BANK-2 — 은행 자동수집 화면·연동센터 상태
risk: medium
owns:
  - "src/app/[lang]/finance/bank/**"
  - "src/components/finance/bank/**"
  - "src/hooks/finance/useBankCodef*.ts"
  - "src/lib/integrations/integrationStatus.ts"
  - "src/lib/integrations/integrationStatus.test.ts"
  - "src/app/api/settings/integrations/route.ts"
  - src/locales/ko.json
  - REPORT_BANK-2.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/app/[lang]/finance/bank src/components/finance/bank src/lib/integrations && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/lib/integrations src/components/finance
attempt: 1
prior_failure:
  - "비밀번호·인증서 비밀번호는 저장 0 — CODEF 공개키 RSA 암호화 후 전송만(카드와 같음). 로그에 계좌번호는 끝 4자리"
  - "외부 HTTP 는 시험에서 global.fetch 목 — 실제 호출 0회"
  - "새 문구 키는 ko.json 에만(D3) / 파일 wc -l 199 이하 / ₩ 금지"
open:
  - none
design:
  - docs/design/bank-codef/
---

# BANK-2 — 은행 자동수집 화면·연동센터 상태

## 할 일 (FLOW·WIREFRAME) — 선행 BANK-1
연결·계좌 선택·매핑·동기화 결과, 키 없음/플래그 꺼짐 대체 문구, 연동센터 `bank` 행 3갈래(SPEC §4).

## 공통
- `design:` 4문서 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지. 키 없으면 가짜 성공 금지(PROVIDER_NOT_CONFIGURED).
- M 배치 완료 조건: verify exit 0 + FLOW 핵심 경로 스크린샷(키 없음 경로 + 목 응답 경로).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(finance): BANK-2 은행 자동수집 화면·연동센터 상태 반영`
