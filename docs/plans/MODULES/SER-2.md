---
intent: SER-2 — 출하·반품 시리얼 연결·조회 API·백필
risk: high
owns:
  - "src/app/api/logistics/shipments/**"
  - "src/app/api/sales/returns/**"
  - "src/app/api/inventory/serials/**"
  - "src/services/inventory/serials/**"
  - src/locales/ko.json
  - scripts/harness/baseline.json
  - REPORT_SER-2.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/app/api/logistics/shipments src/app/api/sales/returns src/app/api/inventory/serials && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/app/api/logistics src/app/api/sales src/app/api/inventory
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — effect/callback 의존성 금지 / 새 문구 키는 ko.json 에만(D3)"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하 / ₩ 금지(원)"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경은 REPORT '규칙·인덱스 변경 목록'으로만"
open:
  - none
design:
  - docs/design/serial-numbers/
---

# SER-2 — 출하·반품 시리얼 연결·조회 API·백필

## 할 일 (SPEC §2 출하·반품, §3) — 선행 SER-1
시리얼 관리 품목 출하 시 시리얼 필수(409 SERIALS_REQUIRED) — **기존 출하 화면이 시리얼을 안 보내므로 화면 수정이 같이 필요**: 화면 파일이 owns 밖이면 서버는 "시리얼 관리 품목만" 필수로 두고 화면은 SER-3 에서. 조회 API·백필(master, 멱등).

## 공통
- `design:` 4문서 먼저(문서와 다르면 문서 기준·open). 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지.
- 상태 변경 = `/api/*` + firebase-admin 트랜잭션 + zod + `verifyUser`·모듈 게이트·권한·지점 스코프 + 감사로그 + 월 마감 잠금 검사(회계 영향 시).
- **M 배치 완료 조건:** verify exit 0 + FLOW 핵심 경로 브라우저 주행 스크린샷(E2E-0 이 있으면 에뮬레이터 시드로, 없으면 로컬 개발 서버 + 시드 계정 — 사실을 적는다).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(inventory): SER-2 출하·반품 시리얼 상태 연결·시리얼 조회 API·기존 데이터 백필`
