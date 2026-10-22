# REPORT TI-2a: 세금계산서 공급자 인터페이스 · 목 · SecretKey 복호화 팩토리

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/finance/taxInvoice/provider.ts` (신규)
- `src/lib/finance/taxInvoice/provider.test.ts` (신규)
- `src/lib/finance/taxInvoice/mockProvider.ts` (신규)
- `src/lib/finance/taxInvoice/mockProvider.test.ts` (신규)
- `src/lib/finance/taxInvoice/mockProvider.input.test.ts` (신규)
- `src/lib/finance/taxInvoice/providerFactory.server.ts` (신규)
- `src/lib/finance/taxInvoice/providerFactory.server.test.ts` (신규)
- `src/lib/finance/taxInvoice/taxCrypto.ts` (신규, COBIL-admin에서 바이트 단위 동일 복사)
- `src/lib/finance/taxInvoice/taxCrypto.test.ts` (신규, COBIL-admin에서 바이트 단위 동일 복사)
- `src/lib/finance/taxInvoice/noKeyLeak.test.ts` (신규)
- `REPORT_TI-2a.md` (신규)

owns 외 파일 수정 0건.

## 2. 항목별 구현 결과
1. **실패하는 시험 먼저**: 시험 파일 5개 작성 후 `npx vitest run src/lib/finance/taxInvoice` 실행 시 5개 스위트 모두 모듈 미존재(Cannot find module)로 실패 확인.
2. **taxCrypto 동일 복사**: COBIL-admin의 `taxCrypto.ts`, `taxCrypto.test.ts`를 복사 후 `cmp` 검증 통과(바이트 동일).
3. **공급자 인터페이스 (provider.ts)**:
   - `TaxInvoiceProvider`, `IssueResult`, `CancelResult`, `GetInfoResult`, `ProviderFail`, `ProviderUnknown`, `ProviderState` 타입 정의 완료.
   - 순수 헬퍼 `isCorpNum`, `isMgtKey`, `isMemo`, `failOf`, `invalidInput` 구현.
4. **목 공급자 (mockProvider.ts)**:
   - 인스턴스 메모리 기반 `MockStore` 및 `createMockProvider`, `resetMockStore` 구현.
   - 사업자번호 끝자리별 정발행/역발행/취소/조회 시나리오 완전 구현.
   - `sha256` 기반 결정적 24자리 국세청 모의 승인번호 생성.
5. **공급자 팩토리 (providerFactory.server.ts)**:
   - `VERCEL_ENV`에 따른 환경 격리: `production`이 아닌 경우 DB 조회 없이 `mock` 반환.
   - `production` 환경에서 `system_config/global_apis`의 암호화 키(`popbill_auth_key_enc`) 복호화 및 주입.
   - 키 누락 및 복호화 실패 변형에 대해 `POPBILL_KEY_NOT_CONFIGURED` 및 `POPBILL_KEY_INVALID` 매핑.
   - 평문 `popbill_auth_key` 무시 및 비밀/봉투 유출 0건 보장.
6. **보안 검증 (noKeyLeak.test.ts)**:
   - console spy 5종 감시 및 복호화 실패/성공 경로에서 평문 키/봉투 유출 0건 및 console 호출 0회 검증 통과.

## 3. 실패하는 시험 먼저 출력 (비밀 없음)
```
⎯⎯⎯⎯⎯⎯ Failed Suites 5 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/finance/taxInvoice/mockProvider.input.test.ts [ src/lib/finance/taxInvoice/mockProvider.input.test.ts ]
Error: Cannot find module './mockProvider' imported from A:/안티그래비티/코빌원/MY-DB-ti-2a/src/lib/finance/taxInvoice/mockProvider.input.test.ts

 FAIL  src/lib/finance/taxInvoice/mockProvider.test.ts [ src/lib/finance/taxInvoice/mockProvider.test.ts ]
Error: Cannot find module './mockProvider' imported from A:/안티그래비티/코빌원/MY-DB-ti-2a/src/lib/finance/taxInvoice/mockProvider.test.ts

 FAIL  src/lib/finance/taxInvoice/noKeyLeak.test.ts [ src/lib/finance/taxInvoice/noKeyLeak.test.ts ]
Error: Cannot find module './taxCrypto' imported from A:/안티그래비티/코빌원/MY-DB-ti-2a/src/lib/finance/taxInvoice/noKeyLeak.test.ts

 FAIL  src/lib/finance/taxInvoice/provider.test.ts [ src/lib/finance/taxInvoice/provider.test.ts ]
Error: Cannot find module './provider' imported from A:/안티그래비티/코빌원/MY-DB-ti-2a/src/lib/finance/taxInvoice/provider.test.ts

 FAIL  src/lib/finance/taxInvoice/providerFactory.server.test.ts [ src/lib/finance/taxInvoice/providerFactory.server.test.ts ]
Error: Cannot find module './taxCrypto' imported from A:/안티그래비티/코빌원/MY-DB-ti-2a/src/lib/finance/taxInvoice/providerFactory.server.test.ts

 Test Files  5 failed | 10 passed (15)
      Tests  83 passed (83)
```

## 4. verify 실행 결과 (exit code 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.12 A:/안티그래비티/코빌원/MY-DB-ti-2a

 Test Files  16 passed (16)
      Tests  111 passed (111)
   Start at  11:52:04
   Duration  1.40s (transform 1.51s, setup 0ms, import 2.99s, tests 1.64s, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
VERIFY_ALL_PASSED_EXIT_0
```

## 5. 커밋 확인
`git log -1 --format=%s`:
`feat(finance): TI-2a 세금계산서 공급자 인터페이스·목 공급자·SecretKey 복호화 팩토리(네트워크 없음, 운영 서버 아니면 항상 목)`

## 6. 처리하지 못한 항목 및 범위 밖 발견 사항
- 처리하지 못한 항목: 없음 (모든 항목 구현 완료)
- 범위 밖이라 안 고친 사항: 없음
