---
intent: BANK-1 — 은행 자동수집 서버(기본 팝빌 계좌조회, CODEF 대안 — D12)
risk: high
owns:
  - "src/lib/codef/**"
  - "src/lib/bank/**"
  - "src/app/api/finance/bank/auto/**"
  - "src/lib/bank/providers/**"
  - "src/lib/finance/taxInvoice/popbill*"
  - "src/app/api/finance/bank/accounts/**"
  - "src/services/finance/bankCodef/**"
  - src/locales/ko.json
  - REPORT_BANK-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/codef src/lib/bank src/app/api/finance/bank src/services/finance/bankCodef && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/lib/codef src/lib/bank src/app/api/finance/bank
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

# BANK-1 — 은행 CODEF 매퍼·연결·동기화 서버

## 할 일 (SPEC 맨 위 ★개정 표 우선, 그다음 §3~§6)
0. `BankCollectProvider` 추상화 + **팝빌 구현(기본)**·CODEF 구현(대안)·목. 계좌 등록은 ADDON-1 결제 확정 뒤에만. API 경로 `/api/finance/bank/auto/*`. 아래 1~4 의 CODEF 문구는 대안 구현에만 해당.
1. CODEF 개발자 문서로 법인 은행 보유계좌·수시입출 거래내역 상품 경로·필드 확인 → `codefOrganizations.ts` 은행 기관 표, `codefBankMapper.ts`(→ `bankRowNormalize` 입력 형태).
2. 연결 문서 `organizations[].kind` 확장(기존 카드 문서 호환 시험), 동의 문구 버전 올림.
3. API 5개(SPEC §4) — 기능 플래그(`isBankCodefEnabled` — 기존 플래그 체계에 추가, 기본 꺼짐) + 키 없음 409.
4. 시험: SPEC §6 전부(엑셀과 동일 거래 1건 핵심).

## 공통
- `design:` 4문서 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지. 키 없으면 가짜 성공 금지(PROVIDER_NOT_CONFIGURED).
- M 배치 완료 조건: verify exit 0 + FLOW 핵심 경로 스크린샷(키 없음 경로 + 목 응답 경로).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(finance): BANK-1 은행 거래내역 CODEF 자동수집 서버 — 카드 연결 재사용·엑셀과 같은 정규화·중복 1건`
