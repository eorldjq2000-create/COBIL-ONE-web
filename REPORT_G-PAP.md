# REPORT: G-PAP — 포털 인증 지점 검사 정상화 + 하네스 등록

## 1. 수정 파일 목록 (owns 대조)
- scripts/harness/portal-auth-points.mjs (owns 일치)
- scripts/harness.mjs (owns 일치)
- REPORT_G-PAP.md (owns 일치)

## 2. 바꾸기 전 FAIL 12건
```
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/inventory/lots/reconcile/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/inventory/lots/settings/off-requests/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/inventory/lots/settings/off-requests/[id]/approve/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/inventory/lots/settings/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/inventory/settings/lot-policy/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/dispatch/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/dispatch/sheets/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/dispatch/sheets/[id]/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/drivers/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/drivers/[id]/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/vehicles/route.ts
[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: src/app/api/logistics/vehicles/[id]/route.ts
```

## 3. 바꾼 뒤 PASS
```
[Portal Auth Points Gate] PASS (모든 검사 통과)
```

## 4. 자체 시험 (--self-test) 출력
```
[Portal Auth Points Gate] --self-test 시작
  PASS ① verifyUser (@/lib/api-auth) 단독 호출 -> 통과
  PASS ② verifyIdToken 원시 함수 호출 (목록 밖) -> 실패
  PASS ③ verifyUser (./myAuth) 임의 import (목록 밖) -> 실패
  PASS ④ verifyUser + verifyIdToken 복합 호출 (목록 밖) -> 실패
[Portal Auth Points Gate] --self-test PASS (4/4 통과)
```

## 5. verify 실제 출력 및 exit code
- 명령: `node scripts/harness/portal-auth-points.mjs && node scripts/harness/portal-auth-points.mjs --self-test && node -e "const s=require('fs').readFileSync('scripts/harness.mjs','utf8');if(!/name: 'portal-auth-points'/.test(s)){console.error('게이트 미등록');process.exit(1)}console.log('OK')"`
- Exit code: 0
- verify 끝 10줄:
```
[Portal Auth Points Gate] PASS (모든 검사 통과)
[Portal Auth Points Gate] --self-test 시작
  PASS ① verifyUser (@/lib/api-auth) 단독 호출 -> 통과
  PASS ② verifyIdToken 원시 함수 호출 (목록 밖) -> 실패
  PASS ③ verifyUser (./myAuth) 임의 import (목록 밖) -> 실패
  PASS ④ verifyUser + verifyIdToken 복합 호출 (목록 밖) -> 실패
[Portal Auth Points Gate] --self-test PASS (4/4 통과)
OK
```

## 6. 미처리 항목 / 범위 밖 발견 사항
- 미처리 항목: 없음 (모두 완료)
- 범위 밖이라 안 고친 발견 사항: 없음
