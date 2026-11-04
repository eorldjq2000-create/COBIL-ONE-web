# 자동 실사용 검증(E2E) 트랙 — SPEC

## 1. 현재 사실 (클로드 확인 2026-11-04)
| 항목 | 상태 | 근거 |
|---|---|---|
| Playwright | 설정 있음(`testDir: tests/e2e`, webServer=`npm run dev`, chromium 1개) | `playwright.config.ts` |
| 에뮬레이터 | Firestore 8080·Storage 9199·Auth 9099, singleProjectMode | `firebase.json` |
| 에뮬레이터 사용처 | 규칙 시험 11개, 레이트리밋·LOT 동시성 | `package.json` `test:rules` 등, `tests/rules/*` |
| **앱의 에뮬레이터 연결** | **없음** — 클라이언트 `connect*Emulator` 0건 | `src/lib/firebase.ts` |
| 서버(firebase-admin) | `FIRESTORE_EMULATOR_HOST`·`FIREBASE_AUTH_EMULATOR_HOST`·`FIREBASE_STORAGE_EMULATOR_HOST` 환경변수로 자동 연결(SDK 기본 동작). 단 `getAdminApp()` 이 `FIREBASE_PRIVATE_KEY` 형식 검사 → 시험용 1회 키 생성 | `src/lib/firebase-admin.ts:37-43` |
| MFA | 권한자 MFA 서버 강제(2026-10-31~), 앱 자체 TOTP | `src/lib/api-auth.ts`(`accessGate`·`piiMfaGate`), `src/lib/totp.ts` |
| CI | `e2e-smoke` 잡은 `E2E_BASE_URL` 변수 있을 때만 — 현재 사실상 미실행 | `.github/workflows/ci.yml:23-37` |

## 2. 에뮬레이터 연결 (E2E-0)
- 클라이언트 `src/lib/firebase.ts`: `process.env.NEXT_PUBLIC_USE_EMULATORS === '1'` **그리고** `process.env.NODE_ENV !== 'production'` **그리고** 호스트가 `127.0.0.1|localhost` 일 때만 `connectAuthEmulator`·`connectFirestoreEmulator`·`connectStorageEmulator`. 시험: 운영 조건에서 연결 함수 호출 0(단위시험), 빌드 산출물에 활성 경로가 남아도 조건 3개 중 하나라도 거짓이면 미연결.
- 서버: 시험 실행 스크립트가 `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` 등 환경변수 + 1회용 RSA 키(`openssl genpkey`)로 `FIREBASE_PRIVATE_KEY`·`FIREBASE_CLIENT_EMAIL`·`FIREBASE_PROJECT_ID=demo-cobil-e2e` 설정. `demo-` 접두 프로젝트는 에뮬레이터 전용(운영 접촉 불가).
- 실행: `npm run test:e2e:emu` = `firebase emulators:exec --only auth,firestore,storage --project demo-cobil-e2e "node scripts/e2e/run.mjs"` → 시드 → `next build && next start`(dev 보다 운영에 가까움, 시간 길면 dev 옵션) → Playwright → 결과.

## 3. 시드 (`scripts/e2e/seed/`)
| 대상 | 내용 |
|---|---|
| 회사 | `E2E-HQ`(본사 + 지점 `BR1`), 구독 ACTIVE·전 모듈, `isDemoMode:false`(실사용 동일 경로) |
| 계정 | master·admin·staff(영업)·staff(창고)·branch_staff(BR1)·portal_user(거래처) — Auth 에뮬레이터에 생성, Users 문서·권한, **MFA 비밀키 고정값**(시드에서만 알려진 base32) |
| 기초 데이터 | 품목 30(LOT 대상 5)·창고 2·거래처 10·공급사 5·BOM 2·라우팅 1·계정과목·직원 6·휴가 정책·결재선 |
| 시계 | Playwright `page.clock`(KST 고정 2026-10-15 10:00) + 서버는 `E2E_FIXED_NOW`(서버 시간 의존 경로가 있으면 목 — 조사 후) |
- 생성기는 순수 함수(`buildSeed(template)`) + 쓰기 어댑터(에뮬레이터 admin SDK) 분리 → **관리자 F12 데모 회사**가 같은 `buildSeed` 를 운영 Firestore 어댑터로 재사용.
- 시험 헬퍼 `tests/e2e/helpers/login.ts`: 이메일·비밀번호 로그인 → MFA 화면이면 `src/lib/totp.ts` 로 현재 코드 생성해 입력.

## 4. 흐름 시험 (각 시험 = 시드 직후 상태에서 독립 실행, 단계별 스크린샷 `test-results/e2e/<id>/NN-단계.png`)
| ID | 흐름 | 단언 |
|---|---|---|
| E2E-1 | 견적 작성 → 수주 전환 → 출하 → 거래명세서 → 세금계산서(키 없음 → "발행 대기"·PROVIDER_NOT_CONFIGURED) → 수금 등록 → 채권 감소·전표 생성 | 금액 1원 일치(견적=수주=명세서=전표), 이중 클릭 수금 1건 |
| E2E-2 | 구매요청 → 발주 → 입고 → 검수(합격/불합격) → 재고 증가·LOT → 바코드 출고 | 재고 수불 합계, LOT 잔량 |
| E2E-3 | MPS → MRP 전개 → 생산지시 → 라우팅 실적(양품·재작업·폐기) → 품질검사 → NCR → CAPA 404 아님 | 수율·재고 반영 |
| E2E-4 | 일반전표 → 승인 → 월 마감 잠금 → 잠긴 달 쓰기 409 → 재무제표 표시 → 부가세 엑셀 업로드 | 차대 일치, 잠금 경로 전부 |
| E2E-5 | 출퇴근 → 휴가 신청·결재 → 급여 계산·명세서 → 연말정산 화면 | 공제액 = TAX-CHK 벡터 |
| E2E-6 | 결재 상신·병렬 합의·반려·재상신 / 권한별로 **보이면 안 되는 것**(직원이 급여 전체·지점 직원이 타 지점 데이터) 직접 URL 접근 403/빈 화면 | 지점 격리·권한 |
| E2E-7 | 375px: 주요 화면 20개 캡처 + `scrollWidth <= clientWidth` 단언(UX-3 검증) | 가로 스크롤 0 |
| PERF-1 | 시드 확장(수주 1만·재고 이동 1만·전표 1만) → 목록 첫 표시·집계 API 응답 시간 측정 | 기준(제안): 목록 1.5s·집계 3s — 초과는 목록화(실패 아님) |
| TAX-CHK | 급여·4대보험·간이세액·부가세 계산 **시험 벡터 표**(입력·기대값·근거 고시) + 사람 확인 체크리스트 | 벡터 = 코드 결과 |
| FINAL-HUMAN | 사장님 실테스트: 1개 회사 한 달 업무 시나리오(체크리스트) | — |

## 5. 불안정 시험 정책
재시도 0(로컬)·CI 1회만, 10회 연속 통과 못 하면 원인 수정 전까지 병합 금지. 대기는 `expect.poll`/요소 조건으로(고정 sleep 금지).

## 6. CI
`ci.yml` 에 `e2e-emu` 잡(Java 설치 — 에뮬레이터 필요, firebase-tools devDependency 이미 있음) — 경로 필터 없이 PR 마다, 스크린샷·트레이스 산출물 업로드. 기존 `e2e-smoke`(외부 URL) 유지.
