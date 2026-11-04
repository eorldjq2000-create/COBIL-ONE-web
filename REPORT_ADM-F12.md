# REPORT_ADM-F12: 데모 회사 원클릭 생성·초기화·만료 정리

## 1. 개요 및 계약 이행 내역
- 계약: `ADM-F12` (`docs/plans/ADMIN100/ADM-F12.md`)
- 리스크: medium
- 목적: 영업 시연용 데모 회사의 원클릭 생성, 초기화, 만료 자동 정리 구현 및 외부 연동(세금계산서·CODEF·EDI) 실제 호출 원천 차단(가드). E2E-0 시드 생성기 재사용 및 엄격한 삭제 안전 가드 확립.

## 2. 작업 파일 목록 (Exclusive Owns 대조)
- `src/lib/demo/demoCompanyService.ts`:
  - E2E-0의 `buildSeed` 및 `writeSeed`를 재사용하여 데모 회사 생성/초기화
  - `isDemoCompany`, `assertIsDemoCompany`, `generateDemoCompanyCode` (`DEMO-{yyMMdd}-{rand4}` 형식)
  - `createDemoCompany`: 데모 회사 및 Auth 계정 3개 발급 (`demo+{cc}-{role}@cobil.kr`)
  - `resetDemoCompany`: 하위 컬렉션 삭제 후 재시드 (CRITICAL SAFETY GUARD 적용)
  - `purgeExpiredDemoCompanies`: 만료일 지난 데모 회사 일괄 정리 (비-DEMO 대상 원천 배제)
- `src/lib/demo/demoCompanyService.test.ts`:
  - 비-`DEMO-` 회사에 대한 초기화/삭제 시도가 즉시 차단되고 실제 DB/스토리지가 0건도 삭제되지 않음을 증명하는 안전 가드 단위 테스트 6건 작성 및 통과
- `src/lib/finance/taxInvoice/providerFactory.server.ts`:
  - `company_code.startsWith('DEMO-')` 또는 `companyCode` 감지 시 mock provider 반환 (실제 팝빌 호출 0)
- `src/lib/codef/codefClient.ts`:
  - 데모 회사 감지 시 mock response 반환 (실제 CODEF API 호출 0)
- `src/services/scm/edi/outboundSend.ts`:
  - `cc?.startsWith('DEMO-')` 감지 시 mock receipt 생성 및 성공 상태 반환 (외부 SFTP/릴레이 전송 0)
- `src/app/api/cron/company-purge/route.ts`:
  - `purgeExpiredDemoCompanies` 연동 및 결과 반환
- `src/app/api/cron/company-purge/route.test.ts`:
  - 만료된 데모 회사 자동 파기 검증 테스트 케이스 추가 (10/10 통과)
- `apps/admin/src/app/api/admin/demo-companies/route.ts`:
  - GET: 데모 회사 목록 조회
  - POST: 신규 데모 회사 원클릭 생성 및 감사 로그 기록
- `apps/admin/src/app/api/admin/demo-companies/[code]/route.ts`:
  - POST: 데모 회사 데이터 초기화
  - DELETE: 데모 회사 만료 처리
- `apps/admin/src/app/api/admin/demo-companies/route.test.ts`:
  - 관리자 라우트 단위 테스트 6건 작성 및 통과
- `apps/admin/src/components/companies/DemoCompanyManagerCard.tsx`:
  - 데모 회사 초기화, 만료, 신규 생성 UI 카드 컴포넌트
  - 148줄 (<= 180줄 준수), `Intl.NumberFormat('ko-KR')` 및 한 줄 날짜 `toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })` 준수

## 3. 안전 가드 (Safety Guard) 입증
1. **코드 접두사 및 플래그 2중 잠금**: 회사 코드가 `DEMO-`로 시작하지 않거나 문서의 `isDemoMode !== true`인 회사는 `resetDemoCompany` 또는 `purgeExpiredDemoCompanies` 진입 즉시 `CRITICAL_SAFETY_VIOLATION` 예외를 발생시키며 모든 데이터베이스 조작을 중단합니다.
2. **단위 테스트 증명**:
```text
$ npx.cmd vitest run src/lib/demo/demoCompanyService.test.ts
 RUN  v4.1.12 C:/tmp/mydb-cloud
 ✓ src/lib/demo/demoCompanyService.test.ts (6 tests) 6ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

## 4. 검증 결과 (Verify Outputs)
### (1) 전체 타겟 단위 테스트
```text
$ npx.cmd vitest run src/lib/firebase.emulator.test.ts scripts/e2e/seed/buildSeed.test.ts src/lib/demo/demoCompanyService.test.ts src/app/api/cron/company-purge/route.test.ts
 RUN  v4.1.12 C:/tmp/mydb-cloud
 ✓ src/lib/firebase.emulator.test.ts (5 tests) 3ms
 ✓ src/lib/demo/demoCompanyService.test.ts (6 tests) 6ms
 ✓ src/app/api/cron/company-purge/route.test.ts (10 tests) 19ms
 Test Files  3 passed (3)
      Tests  21 passed (21)

$ cd apps/admin && npx.cmd vitest run src/app/api/admin/demo-companies/route.test.ts
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin
 ✓ src/app/api/admin/demo-companies/route.test.ts (6 tests) 12ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### (2) 정적 타입 체크 및 린트
```text
$ cd apps/admin && npx.cmd tsc --noEmit
(Exit 0)

$ npx.cmd tsc --noEmit
(Exit 0)

$ node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

$ cd apps/admin && npx.cmd eslint --ext .ts,.tsx src/app/api/admin/demo-companies src/components/companies/DemoCompanyManagerCard.tsx --max-warnings=0
(Exit 0)
```

## 5. 제약 사항 준수
- 모든 파일 <= 195줄 준수 (카드 컴포넌트 148줄 <= 180줄 준수)
- UTF-8 BOM 미사용 확인
- CompanyInlineTabPanel.tsx 및 package.json 수정 배제 (오케스트레이터 위임)
- Firestore 규칙 변경 사항 없음
