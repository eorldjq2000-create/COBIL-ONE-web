---
intent: COST-1 — 원가 설정·표준원가 계산
risk: medium
owns:
  - "src/lib/costing/**"
  - "src/app/api/costing/settings/**"
  - "src/app/api/costing/standard/**"
  - "src/services/costing/**"
  - src/locales/ko.json
  - scripts/harness/baseline.json
  - REPORT_COST-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/costing src/app/api/costing src/services/costing && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/lib/costing src/app/api/costing
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — effect/callback 의존성 금지 / 새 문구 키는 ko.json 에만(D3)"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하 / ₩ 금지(원)"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경은 REPORT '규칙·인덱스 변경 목록'으로만"
open:
  - none
design:
  - docs/design/costing/
---

# COST-1 — 원가 설정·표준원가 계산

## 할 일 (SPEC §1~§4 표준원가 부분)
입력 출처 조사(표준단가·공정 표준시간 필드 존재 여부 — 없으면 **필드 추가는 open**, 이번엔 최근 입고 단가·0시간으로 계산하고 표시), `standardCost` BOM 재귀·순환 감지, 설정 API, 표준원가 버전 저장.

## 공통
- `design:` 4문서 먼저(문서와 다르면 문서 기준·open). 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지.
- 상태 변경 = `/api/*` + firebase-admin 트랜잭션 + zod + `verifyUser`·모듈 게이트·권한·지점 스코프 + 감사로그 + 월 마감 잠금 검사(회계 영향 시).
- **M 배치 완료 조건:** verify exit 0 + FLOW 핵심 경로 브라우저 주행 스크린샷(E2E-0 이 있으면 에뮬레이터 시드로, 없으면 로컬 개발 서버 + 시드 계정 — 사실을 적는다).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(costing): COST-1 원가 설정·제품 표준원가 계산(BOM 재귀·순환 감지·버전 저장)`
