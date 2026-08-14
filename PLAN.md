# Group 3: 고아 결제 라우트 제거

## 배경
`docs/API_CONTROL_MATRIX.md` 47개 고위험 라우트 보안 검수 중 발견. 아래 2개 라우트는 코드베이스 전체(`src/`)에서 호출하는 곳이 0개(grep으로 재확인 완료)인 완전히 죽은 라우트이며, 둘 다 인증 우회/위조가 가능한 상태로 공개 URL에는 여전히 노출돼 있음. 회사는 포트원(PortOne)만 결제 수단으로 사용 중이므로 두 라우트 모두 필요 없음 — 사용자 확인받고 삭제로 결정.

## 작업 내용

1. `src/app/api/payments/verify/route.ts` 파일 삭제
   - 사유: Google Play 인앱결제 검증용이었으나 미완성 상태. Google Play 키 미설정 시 또는 `userEmail === 'google_test@test.com'`이면 인증 없이 `isVerified=true`를 반환하는 우회 로직이 있음. 호출하는 곳 없음(grep 확인).

2. `src/app/api/billing/charge/route.ts` 파일 삭제
   - 사유: `ENABLE_REAL_PG_CHECK` 환경변수(코드베이스 어디에도 설정/참조 없음)가 `'true'`가 아니면 실제 PG 검증 없이 통과되는 목업 결제 로직. 호출하는 곳 없음(grep 확인).

## 검증
- 삭제 후 `grep -r "payments/verify\|billing/charge" src/` 결과 0건 확인
- `npx tsc --noEmit` (반드시 `.next`, `tsconfig.tsbuildinfo` 삭제 후 재실행 — incremental 캐시로 인한 오탐 방지)
- `npm run build` 정상 완료
- `npm run lint` 0 warnings 유지
- 삭제로 인한 다른 파일의 import 깨짐 없는지 확인 (원래 참조가 없었으므로 없을 것으로 예상되나 build/tsc로 재확인)
- 커밋: `git add -A && git commit` (메시지: 고아 결제 라우트 제거 사유 명시)
- **원격 push까지 이 작업의 일부로 실행할 것**: `git push origin main`
