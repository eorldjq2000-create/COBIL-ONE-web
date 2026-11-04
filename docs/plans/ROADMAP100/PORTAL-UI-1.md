---
intent: PORTAL-UI-1 — 고객 조회 포털 거래처 화면(서버 완료분에 화면 연결)
risk: high
owns:
  - "src/app/[lang]/portal/**"
  - "src/components/portal/**"
  - "src/lib/portal/client/**"
  - "src/data/erpModules/**"
  - src/locales/ko.json
  - REPORT_PORTAL-UI-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/portal" src/components/portal src/lib/portal/client src/data/erpModules && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/portal-auth-points.mjs && npx vitest run src/lib/portal src/components/portal src/data/erpModules
attempt: 1
prior_failure:
  - "API 응답 형태를 지어내지 마라 — 라우트 코드·시험에서 읽어 types.ts 로"
  - "새 문구 키는 ko.json 에만(D3), 파일 wc -l ≤199, ₩ 금지"
open:
  - none
design:
  - docs/design/customer-portal/
---
# PORTAL-UI-1
SPEC §1~§3 전부(화면 7개·가드·오류 매핑·메뉴 활성화). 서버(`src/app/api/portal/**`)는 수정 금지 — 필요하면 open. M 배치: 로그인→요약→주문→명세서 PDF 스크린샷(375·1280). 커밋 `git -c core.hooksPath=/dev/null commit -m "feat(portal): PORTAL-UI-1 거래처 조회 포털 화면(로그인·요약·주문·출하·청구서·원장·계정)"`.
