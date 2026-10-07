# IV5 재고 상태·이동평균 단가 백필 스크립트 리포트

## 1. 사용법 (3줄)
1. Dry-Run (조회 및 변경 예정 건수 확인): `node scripts/backfill-stock-status.mjs --company <cc>`
2. 실제 DB 반영 (--apply): `node scripts/backfill-stock-status.mjs --company <cc> --apply`
3. 단위 테스트 검증 (--self-test): `node scripts/backfill-stock-status.mjs --self-test`

## 2. self-test 결과
- 실행 명령: `node scripts/backfill-stock-status.mjs --self-test && npx eslint --max-warnings=0 scripts/backfill-stock-status.mjs`
- 결과: PASS (exit code: 0)
- 출력: `PASS: all self-test assertions succeeded`
