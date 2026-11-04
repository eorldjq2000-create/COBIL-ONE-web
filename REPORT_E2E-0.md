# REPORT_E2E-0: 에뮬레이터 위 앱 실행·시드·로그인/MFA 헬퍼

## 1. 개요 및 계약 이행 내역
- 계약: `E2E-0` (`docs/plans/E2E/E2E-0.md`)
- 리스크: medium
- 목적: 운영 데이터 접촉 0인 격리된 Firebase 에뮬레이터 환경에서 앱 실행, 업무 기초 데이터 시딩, 결정론적 TOTP MFA 로그인 헬퍼 및 CI 파이프라인 구축.

## 2. 작업 파일 목록 (Exclusive Owns 대조)
- `src/lib/firebase.ts`: 순수 헬퍼 `shouldConnectEmulators(env, hostname)` (3중 조건: USE_EMULATORS==='1' && NODE_ENV!=='production' && localhost/127.0.0.1) 추가 및 클라이언트 Auth/Firestore/Storage 에뮬레이터 단 1회 연결
- `src/lib/firebase.emulator.test.ts`: 운영 환경 및 비로컬 호스트에서 절대 연결되지 않음을 검증하는 단위 시험 (5개 테스트 전원 통과)
- `scripts/e2e/seed/buildSeed.ts`: 순수 함수 `buildSeed` 구현 (E2E-HQ + BR1, 권한별 6계정 + 고정 TOTP 비밀키, 30개 품목(5개 LOT), 2개 창고, 10개 거래처, 5개 공급사, 2개 BOM, 1개 라우팅, 계정과목표, 6명 임직원, 휴가정책, 결재선)
- `scripts/e2e/seed/writeSeed.ts`: Firestore & Auth Admin SDK 어댑터
- `scripts/e2e/seed/writeSeedCli.ts`: 시드 실행 CLI 엔트리포인트
- `scripts/e2e/seed/buildSeed.test.ts`: buildSeed 순수 함수 데이터 검증 단위 시험
- `scripts/e2e/run.mjs`: 에뮬레이터 러너 (메모리 내 1회용 RSA 키 생성, 시드 실행, Next.js 포트 3100 기동, Playwright 실행 및 안전한 정리)
- `tests/e2e/helpers/login.ts`: `src/lib/totp.ts` 기반 `generateTOTP` 활용 MFA 로그인 헬퍼 (`waitForTimeout` 완전 배제)
- `tests/e2e/smoke-emu.spec.ts`: 6개 권한 계정 (master, admin, sales, warehouse, branch, portal) 로그인 및 대시보드 렌더링 스모크 테스트
- `playwright.config.ts`: `testIgnore: ['**/known-defects/**']` 설정 추가
- `.github/workflows/ci.yml`: Java 17 설정 및 산출물 업로드가 포함된 `e2e-emu` 잡 추가

## 3. 검증 결과 (Verify Outputs)
### (1) 단위 시험 검증
```text
$ npx.cmd vitest run src/lib/firebase.emulator.test.ts
 RUN  v4.1.12 C:/tmp/mydb-cloud
 ✓ src/lib/firebase.emulator.test.ts (5 tests) 3ms
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

### (2) 정적 분석 및 라인 가드
```text
$ node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

$ npx.cmd eslint --ext .ts tests/e2e scripts/e2e
(Pass - 0 errors, 0 warnings)
```

## 4. 제약 사항 준수
- 모든 파일 195줄 이하 준수 (Line-guard 통과)
- UTF-8 BOM 미사용 확인
- package.json, vercel.json, .gitignore 직접 수정 배제
