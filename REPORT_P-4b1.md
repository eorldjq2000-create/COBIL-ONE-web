# REPORT P-4b1: 포털 로그인

## 1. 수정 및 생성 파일 목록 (owns 대조)
- src/app/api/portal/auth/login/route.ts
- src/app/api/portal/auth/login/route.test.ts
- src/services/portal/portalLogin.ts
- src/services/portal/portalLogin.test.ts
- src/services/portal/portalLoginTx.ts
- src/services/portal/portalLoginTx.test.ts
- REPORT_P-4b1.md

## 2. 항목별 구현 및 시험 결과
1. **portalLoginTx.ts**: `decideLoginInTx` 구현 (읽기 전원 선행, cred_version 불일치 401 카운터 0, 출처 예산·계정 잠금 순차 판정, 실패 시 출처 예산 소진·계정 기여 상한·nd 잠금·기기 fail_count/해제 및 LOCKED/LOGIN_FAIL 기록, DISABLED 403 카운터 불변, ACTIVE 시 기기 쿠키 회전·NEW_DEVICE 플래그, PENDING_EMAIL 기기 등록 없음).
2. **portalLogin.ts**: F10-1~8 흐름 구현 (키 email/password 및 정규화, 비밀번호 NFKC 1~128 길이 검증, IP 30회/대역 100회 비용 상한 429, 미존재 이메일 가짜 해시 1회 후 401 쓰기/기록 0, 기기 판정 및 빠른 거절 429/423 해시 0회, scrypt 계산 후 트랜잭션 판정, 회사/거래처 비활성 검사, P-4b-1 트랜잭션 외 Auth 이메일 되돌림 1회 + DENIED 기록, 커스텀 토큰 {portal: true, sv} 발급, LOGIN/LOGIN_FAIL/LOCKED/DENIED 감사 로그).
3. **login/route.ts**: 16KB 초과 413, zod strict 검증, driverClientIp 및 portal_dc 쿠키 연동, 성공 시 200 + ACTIVE 시 Set-Cookie(Path=/api/portal/auth, HttpOnly, Secure, SameSite=Strict, Max-Age).
4. **시험 결과**:
   - `portalLoginTx.test.ts`: 8개 시험 전체 통과 (엄격 tx 목).
   - `portalLogin.test.ts`: 7개 시험 전체 통과 (Auth 이메일 불일치 복구 트랜잭션 밖 호출 순서 단언 포함).
   - `route.test.ts`: 4개 시험 전체 통과 (쿠키 헤더 속성 검증, PENDING_EMAIL 쿠키 누락 검증, 400/413 검증).
   - 에뮬레이터 동시성 시험(§9-B 13): 클로드가 에뮬레이터로 실행

## 3. verify 실행 결과 (exit code: 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
Test Files  25 passed (25)
Tests  171 passed (171)
[Portal Auth Points Gate] PASS (모든 검사 통과)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (모든 요구사항 완료)

## 5. 범위 밖 발견 사항
- 없음
