# SPEC — 법인카드 승인내역 자동 수집 (CODEF)

> 작성 2026-09-25 · 근거: PRD.md · 코드 조사 기준 커밋 = 작성 시점 작업 트리

## 1. CODEF 사실(문서 확인분)
| 항목 | 값 | 출처 |
|---|---|---|
| 토큰 | `POST https://oauth.codef.io/oauth/token`, `Authorization: Basic base64(id:secret)`, body `grant_type=client_credentials&scope=read`, 유효 1주 | rest-api 가이드 |
| 호스트 | 샌드박스 `https://sandbox.codef.io` / 데모 `https://development.codef.io` / 정식 `https://api.codef.io` | easycodefpy properties.py |
| 토큰↔호스트 | 토큰은 환경 전용. 틀리면 CF-00004(데모 토큰)·CF-00005(정식)·CF-00017(샌드박스) | error-code |
| 요청/응답 | body = JSON 문자열을 **URL 인코딩**해서 전송, 응답도 URL 디코딩 후 JSON 파싱 | easycodefpy connector.py |
| 계정 등록 | `POST /v1/account/create` → `connectedId`, `successList`, `errorList` | connected-id/register |
| 계정 추가/삭제 | `/v1/account/add`(기존 cid에 기관 추가), `/v1/account/delete`(전부 지우면 cid도 삭제) | …/add, …/delete |
| 계정 필드 | countryCode=KR, businessType=CD, clientType=B, organization, loginType(0 인증서/1 아이디), id, password(RSA), loginTypeLevel(신한·롯데), clientTypeLevel(신한), cardNo·cardPassword(RSA)(현대 아이디 로그인 필수) | register |
| RSA | 키관리의 publicKey(base64 DER) + **PKCS#1 v1.5**, 결과 base64 | easycodefpy util.py |
| 승인내역 | `POST /v1/kr/card/b/account/approval-list`, 필수 organization·connectedId·startDate·endDate(yyyyMMdd)·inquiryType("1"=전체) | products/card/common/b/approval |
| 조회기간 | 삼성·롯데·현대 3개월, 신한 6개월, 국민·우리·하나·NH 12개월 등. 범위 초과 시 CODEF가 자동 분할·보정 | approval |
| 한도 | 데모 하루 100회(CF-00012), 동일 요청 중복 CF-00016, 과다 호출 시 기관이 IP 차단 가능 | glossary, approval |

기관코드(예: 0301)는 승인내역 예시에 0301만 확인됨. 나머지 카드사 코드는 **구현 전 CODEF 기관코드표로 확인**(추측 금지).

## 2. 설정(관리자 앱이 쓰고 MY-DB 서버만 읽음)
`system_config/global_apis` (클라이언트 규칙상 superadmin 외 읽기 불가 — 확인됨 firestore.rules L18)
| 필드 | 타입 | 기본 | 비고 |
|---|---|---|---|
| `card_enabled` | bool | false | 기존 필드. 전역 on/off |
| `codef_card_client_id` / `codef_card_client_secret` | string | — | 기존 필드(COBIL-admin useSystemApi.ts L431) |
| `codef_public_key` | string | — | **신규**. 없으면 env `CODEF_PUBLIC_KEY` |
| `codef_env` | `sandbox`\|`demo`\|`production` | `sandbox` | **신규**. 없으면 env `CODEF_ENV`, 그것도 없으면 sandbox |
| `codef_card_daily_sync_limit` | number | 10 | **신규**. 회사당 하루 수동 동기화 횟수 |

- 환경 전환 = `codef_env` + 그 환경의 키 한 쌍을 **동시에** 교체. 한쪽만 바꾸면 CF-00004/5/17 → `CODEF_ENV_MISMATCH`로 매핑.
- 회사별 on/off: 기존 `Companies/{cc}/config/apis.card_enabled`가 전역값을 덮음(useApiConfigState와 같은 해석). 서버도 같은 함수로 판정.
- 긴급 차단: `System_Config/MasterAPIs.kill_switches.codef_finance === false`면 모든 CODEF 호출 전 503. 기존엔 클라이언트만 봤다 — **서버가 직접 읽는다**.
- 읽기 방식: `geminiKeys.ts` 패턴(순수 `extractCodefConfig(data)` + 5분 메모리 캐시 + `bypassCache`). 키 값은 절대 응답·로그에 넣지 않는다.
- ⚠ 관리자 앱에는 `codef_public_key`·`codef_env`·한도 입력칸이 없다. v1은 superadmin이 콘솔로 넣거나 env로 대체(REVIEW Q2).
- ✗ `Companies/{cc}/Settings/APIs.card_api.codef_client_*`(관리자 앱 회사별 키)는 **쓰지 않는다**. 공용 계약 결정 + 그 문서는 회사 구성원 누구나 읽을 수 있음(REVIEW R1).

## 3. 데이터 모델
### 3.1 연결 정보 — 서버 전용
경로 `Companies/{cc}/server_private/codef_card` (단일 문서)
```
connected_id_enc: string        // AES-256-GCM, env CODEF_DATA_KEY. 평문 connectedId 저장 금지
env: 'sandbox'|'demo'|'production' // 이 cid를 만든 환경. 현재 env와 다르면 "재연결 필요"
accounts: [{ organization, login_type: '1', login_type_level?, client_type_level?, connected_at, connected_by }]
last_sync: { started_at, finished_at, status: 'OK'|'PARTIAL'|'ERROR', error_code?, range: {start,end}, written, skipped }
last_success_end: 'YYYYMMDD'    // 증분 조회 기준(KST)
daily: { date: 'YYYY-MM-DD'(KST), count: number }
sync_lock_until: Timestamp|null
```
- 클라이언트 접근: `Companies/{cc}/{document=**}`는 write:false만 있고 `server_private`에 read 규칙이 없어 **기본 거부**. 규칙 파일은 건드리지 않는다(COBIL-admin과 rules-parity 게이트가 묶여 있어 양쪽 수정이 필요해짐). 대신 rules 테스트로 "읽기 거부"를 단언(§10).
- connectedId 암호화 이유: 백업 크론(`firestore-backup`)·콘솔 열람 시 노출돼도 우리 client secret 없이는 못 쓰지만, 둘 다 새는 경우를 한 겹 더 막는다. 비용은 env 1개.
- 비밀번호·카드비밀번호·카드번호 전체: **어디에도 저장하지 않는다**. 요청 처리 중 메모리에만.

### 3.2 거래 — 기존 `Companies/{cc}/CardTransactions`
문서 ID: `CODEF_` + sha256(`organization|resCardNo|resApprovalNo|resUsedDate|resUsedTime`) 앞 32자.
(기존 엑셀 해시 `CARD_{일시}_{금액}_{가맹점}`은 가맹점명에 `/`가 있으면 문서 경로가 깨지고 카드번호를 안 봐서 충돌 — 새 ID에 쓰지 않음)

| 필드 | 값 | 기존 스키마 호환 |
|---|---|---|
| card_no | resCardNo(마스킹 그대로) | ✓ |
| approved_at | `YYYY-MM-DD HH:mm:ss` ← resUsedDate+resUsedTime. 카드사 시각이 이미 KST라 **변환 없음** | ✓ 수동등록 형식과 동일 |
| merchant_name | resMemberStoreName.trim() | ✓ |
| amount | 해외(resHomeForeignType=2 또는 통화≠KRW)면 Number(resKRWAmt), 아니면 Number(resUsedAmount). 파싱 실패 행은 skip+카운트 | ✓ |
| supply_value / tax_value | resVAT 있으면 amount−VAT / VAT, 없으면 엑셀과 같은 `round(amount/1.1)` 추정 + `vat_estimated: true` | ✓ + 신규 플래그 |
| categoryRecommendation | `classifyMerchant(merchant_name).name` 재사용(src/lib/cardClassifier.ts, 엑셀과 동일) | ✓ |
| deductibleStatus | `'DEDUCTIBLE'` 기본값(엑셀에 공제 칸 없을 때와 동일). 불공제 자동판정은 v1 제외 | ✓ |
| entryType | `'CODEF'` (신규 값) | 기존 'MANUAL' 옆에 추가 |
| isScrapped | true | ✓ |
| cancel_status | resCancelYN 0→NORMAL, 1→CANCELLED, 2→PARTIAL, 3→REJECTED | 신규 |
| cancel_amount, approval_no, merchant_biz_no, organization, purchase_yn | CODEF 원값 | 신규 |
| legacy_hash | 엑셀 방식 해시(가맹점명 `/`는 `_`로 치환) | 신규 — 중복 탐지용 |
| created_at | serverTimestamp (수동등록과 동일) | ✓ |
| synced_at | serverTimestamp | 신규 |
| uid | 동기화 실행자 uid (cron이면 `'system:codef'`) | ✓ |

쓰기 규칙: **신규 문서는 create, 기존 문서는 CODEF 소유 필드만 update**(cancel_status, cancel_amount, purchase_yn, synced_at). `claimStatus` 등 사용자 작업 필드는 절대 덮지 않는다. `memberStoreInfoType="3"`(가맹점+부가세)로 조회.

### 3.3 중복 제거
1. 같은 CODEF 행 재수집: 결정적 문서 ID → create 대신 update → **문서 수 불변**.
2. 엑셀로 이미 올린 건: `legacy_hash`와 같은 ID의 문서가 있으면(getAll 배치 조회) **새로 만들지 않고 skip** + `skipped_duplicate_excel` 카운트. 엑셀 일시 형식이 다르면 못 잡는다 — 한계로 명시, 화면에 "엑셀과 겹칠 수 있음" 안내(REVIEW R5).
3. 수동 1건 등록 건은 자동 ID라 매칭 불가 → 중복 가능. v1은 허용하고 목록에 출처 배지로 구분.

## 4. API (전부 `verifyUser` 인증 + 회사코드 일치 + 권한: master/admin 또는 permission_level ≥ 7)
### 4.1 `GET /api/finance/cards/codef/connection` — 상태
응답 `{ enabled, killSwitchOn, env, connected, accounts:[{organization, connected_at}], lastSync, dailyRemaining, needsReconnect }`.
connectedId·키·암호문은 **응답에 없음**. 비활성 회사도 200(enabled:false)으로 화면이 폴백 UI를 그리게 한다.

### 4.2 `POST /api/finance/cards/codef/connection` — 연결
body `{ organization, id, password, loginTypeLevel?, clientTypeLevel?, cardNo?, cardPassword? }`
1. 게이트: kill switch → 전역/회사 토글 → 설정 완비(키·publicKey) → 연결 시도 제한(회사당 5회/시간, `checkRateLimit('codef:connect:'+cc)`).
2. 검증: organization ∈ 허용 목록(카드사 코드표 상수), id 1~64자, password 1~64자, 현대면 cardNo 15~16자리·cardPassword 4자리. zod 없이 수동 검증(기존 라우트 방식).
3. password/cardPassword를 서버에서 RSA 암호화 → 원문 변수 즉시 폐기.
4. 기존 cid 없으면 `/v1/account/create`, 있으면 `/v1/account/add`. 같은 기관 재연결은 먼저 delete 후 add.
5. `errorList` 비었고 connectedId 있으면 저장(§3.1), 아니면 오류 매핑(§6) 후 4xx.
6. 감사 로그(§8) → `{ connected: true, organization }`.
**비밀번호 경로 결정**: 브라우저→우리 서버는 TLS, RSA는 서버에서. 브라우저 암호화를 안 하는 이유 — CODEF는 PKCS#1 v1.5인데 Web Crypto는 RSA-OAEP만 지원해 새 의존성(node-forge 등)이 필요하다. 대신 서버 로그 차단을 테스트로 강제(§10).

### 4.3 `DELETE /api/finance/cards/codef/connection?organization=0301`
CODEF `/v1/account/delete` → 문서의 accounts에서 제거, 마지막이면 문서 삭제. **이미 수집한 CardTransactions는 지우지 않는다**(회계 기록). CODEF 삭제 실패해도 우리 쪽 연결은 끊고 `codef_delete_pending: true` 기록(재시도는 다음 연결/해제 때).

### 4.4 `POST /api/finance/cards/codef/sync` — 수동 동기화 (`export const maxDuration = 300`)
body `{ idempotencyKey }`(클라이언트 UUID, 기존 `IdempotencyKeys` 컬렉션 재사용 — 더블클릭 방지)
1. 게이트(4.2-1과 동일) + 연결 존재 + `env` 일치(불일치 → 409 `CODEF_RECONNECT_REQUIRED`).
2. Firestore 트랜잭션: `sync_lock_until > now`면 409 `SYNC_IN_PROGRESS`; `daily.date==오늘KST && count>=limit`면 429 `DAILY_LIMIT`; 통과 시 count+1, lock=now+6분.
3. 기간(KST, `toKstDateString` 사용): start = last_success_end−3일(늦은 취소·매입 반영용 겹침), 최초면 오늘−30일; end = 오늘.
4. 연결된 기관마다 승인내역 1회 호출(inquiryType "1" 전체, orderBy "0"). 기관 간 순차 처리(동시 호출 = IP 차단 위험).
5. 매핑(§3.2) → 기존 ID getAll(청크 100) → create/update 배치 커밋(`BATCH_CHUNK_SIZE` 재사용, src/lib/excelValidation).
6. 기관별 성공/실패 집계: 전부 성공 OK, 일부 PARTIAL, 전부 실패 ERROR. 성공 기관이 하나라도 있을 때만 last_success_end 갱신.
7. lock 해제, `last_sync` 기록, 감사 로그 → `{ status, written, updated, skipped, errors:[{organization, code, message}] }`.
- 한도 카운트는 **실패해도 차감**(CODEF 호출은 이미 과금·집계됨). 게이트 단계(1)에서 막힌 경우만 차감 안 함.

### 4.5 `useTaxFinance.handleRunScraping`
가짜 에러 제거 → 4.4 호출. 실패 시 기존 "법인카드 수동 등록하기" 토스트는 **유지**(폴백 동선).

## 5. 토큰 캐시
- 모듈 메모리 캐시 `{ env, clientIdHash, token, expMs }`. 만료 1시간 전이면 재발급(easycodef와 같은 기준). exp는 JWT payload `exp` 또는 `expires_in`.
- env나 client_id가 바뀌면 캐시 무효. Firestore 저장 안 함 — 토큰도 bearer 자격증명이고, 콜드스타트마다 1회 재발급해도 1주 유효라 비용 무시 가능.
- CODEF가 401/`invalidToken`이면 캐시 비우고 **1회만** 재시도.

## 6. 오류 매핑 (`codefClient.ts`의 표 하나)
| CODEF | 우리 코드 | HTTP | 화면 문구(요지) | 재시도 |
|---|---|---|---|---|
| CF-00000 | — | 200 | — | — |
| CF-12801, CF-12803, CF-12861, CF-12877 | `CARD_LOGIN_FAILED` | 400 | 아이디/비밀번호 확인. 반복 오류 시 카드사 계정 잠김 주의 | 사용자 |
| CF-12802, CF-12856 | `CARD_ACCOUNT_LOCKED` | 400 | 카드사 사이트에서 잠금 해제 후 다시 | ✗ |
| CF-12833, CF-12855 | `CARD_SITE_ACTION_REQUIRED` | 400 | 카드사 사이트에서 비밀번호 재설정/본인확인 필요 | ✗ |
| CF-04020 | `CODEF_ENCRYPTION_ERROR` | 500 | 운영자 문의(publicKey 불일치) | ✗ |
| CF-00004/00005/00017 | `CODEF_ENV_MISMATCH` | 500 | 운영자 문의 | ✗ |
| CF-00012, CF-00006 | `CODEF_QUOTA` | 429 | 오늘 조회 한도 소진 | 내일 |
| CF-00016 | `SYNC_IN_PROGRESS` | 409 | 이미 처리 중 | 잠시 후 |
| CF-00013, CF-00019 | `CODEF_BLOCKED` | 503 | 운영자 문의 | ✗ |
| CF-13001/13002/13004 | `CARD_QUERY_UNSUPPORTED` | 400 | 조회 기간/방식 미지원 | ✗ |
| 네트워크·타임아웃·CF-09xxx·기타 | `CODEF_UPSTREAM` | 502 | 잠시 후 다시 | ✓ |
- 응답 `error` 필드엔 **우리 코드 + 고정 문구**만. CODEF `message/extraMessage` 원문은 서버 로그에만(error-leak 게이트 대응). `transactionId`는 로그·감사에 남겨 CODEF 문의용.

## 7. 비밀 취급
- 로그 금지 목록: password, cardPassword, cardNo(전체), 요청 body 전체, RSA 암호문, connectedId(평문), client_secret, access token.
- `CodefError`는 `{ code, codefCode, transactionId }`만 가진다. fetch 예외는 새 CodefError로 감싸 원본(요청 body 포함 가능)을 버린다 → `apiError`가 `console.error(error)`를 해도 안전.
- 연결 라우트는 `apiError`를 쓰지 않고 자체 catch로 고정 문구 응답(비밀번호가 담긴 스코프의 예외를 통째로 로그하지 않기 위해).
- Sentry: 해당 라우트 요청 body 수집 여부 구현 전 확인(REVIEW R3).

## 8. 감사 로그
`logWORMEvent`(src/lib/audit/wormLogger.ts) 재사용. actionType은 기존 유니온 안에서: 연결 `CREATE`, 해제 `DELETE`, 동기화 `UPDATE`. targetModule `finance.cards.codef`, targetId = organization 또는 `sync`. after_state에는 `{ organization, status, written, skipped, codefTransactionId }`만. 비밀·cid 금지.

## 9. 정기 수집(선택, v1 미구현)
`/api/cron/codef-card-sync`, 하루 1회 KST 06:00(UTC 21:00), `isAuthorizedCron`, 전역 `codef_card_cron_enabled`(기본 false) + 회사 한도와 별도 카운트. 연결 회사를 순차 처리하고 남은 시간 60초 미만이면 중단(다음 날 이어서). **도입 조건**: 데모에서 수동 사용량·실패율을 2주 본 뒤, CODEF에 배치 호출 허용 여부 확인(REVIEW Q4).

## 10. 테스트 목록 (vitest, CODEF HTTP는 `global.fetch` 목 — 실제 호출 0회)
**codefClient.test.ts**
1. env별 호스트: sandbox/demo/production → 정확한 base URL; 미설정 → sandbox.
2. 토큰: Basic 헤더·form body 형식 단언, 2번째 호출은 fetch 재사용(1회), 만료 1시간 전이면 재발급, env 바뀌면 재발급.
3. 401 → 캐시 비우고 1회 재시도, 2번째도 401이면 CodefError(재시도 2회 아님).
4. 요청 body URL 인코딩 / 응답 URL 디코딩(`+`·`%2B`·한글 가맹점명 포함 변형 3개).
5. RSA: 테스트용 키쌍으로 암호화 → privateDecrypt(PKCS1) 복호화 결과 = 원문.
6. 오류 표: §6의 각 행 대표 코드 → 우리 코드·HTTP. 알 수 없는 코드 → CODEF_UPSTREAM.
7. `extractCodefConfig`: 키 누락/빈문자/공백 → disabled 사유 반환, env 값 오타 → sandbox 아님 **에러**(조용히 정식으로 가지 않게).
**codefCardMapper.test.ts**
8. 국내 승인 1행 → 필드 전부(approved_at `2026-09-01 14:03:07`, amount 숫자).
9. 해외(resKRWAmt 사용), resVAT 있음/없음(vat_estimated), 취소 0/1/2/3, 금액 파싱 불가 → skip.
10. 문서 ID 결정성(같은 입력=같은 ID), 카드번호만 다르면 다른 ID, 가맹점명 `/` 포함 → legacy_hash에 `/` 없음.
**connection/route.test.ts**
11. 권한 6 → 403 + **fetch 0회**. 회사코드 불일치 → 403 + fetch 0회.
12. kill switch off → 503 + fetch 0회. card_enabled false(회사 덮어쓰기 포함) → 403 + fetch 0회.
13. 정상 연결 → 저장 문서에 `connected_id_enc`만 있고 평문 cid·password 없음(문서 JSON 전체 문자열 검색).
14. **비밀 누출 단언**: console.log/error/warn 스파이 전체 인자 문자열에 테스트 비밀번호 `Pw!test-9f3a`가 0회(성공·CF-12801·네트워크 예외 3경로).
15. CF-12802 → 400 CARD_ACCOUNT_LOCKED, 문서 쓰기 0회.
16. GET 상태 응답에 cid·키 문자열 없음.
**sync/route.test.ts** (배치 2)
17. 같은 응답으로 2번 동기화 → CardTransactions 문서 수 동일, 2번째는 update만.
18. 엑셀 legacy_hash 문서 존재 → create 0, skipped 1.
19. 기존 문서의 claimStatus가 동기화 후에도 그대로.
20. 일일 한도 도달 → 429 + fetch 0회. lock 중 → 409 + fetch 0회. 같은 idempotencyKey 재요청 → CODEF 호출 추가 0회.
21. 기관 2개 중 1개 실패 → PARTIAL, last_success_end 갱신, 실패 기관 오류 코드 노출(원문 message 없음).
22. 기간 계산: 최초 30일, 이후 last_success_end−3일, KST 자정 경계(UTC 15:00) 변형 입력.
**tests/rules/codefServerPrivate.test.ts** (배치 1, `npm run test:rules`)
23. 같은 회사 master로 `server_private/codef_card` read → 거부. write → 거부.

## 11. 구현 배치 (각 ≤10 파일, 경로 정확)
**배치 1 — 서버 뼈대 (UI 없음)** · verify: `npm run harness` + `npm run test:rules`
1. `src/lib/codef/codefConfig.ts` — extractCodefConfig·getCodefConfig(캐시)·isCodefCardEnabledFor(cc)·kill switch 읽기
2. `src/lib/codef/codefClient.ts` — 호스트·토큰 캐시·request(인코딩)·rsaEncrypt·CodefError·오류 표
3. `src/lib/codef/codefCardMapper.ts` — CODEF 행 → CardTransactions 필드·ID·legacy_hash (순수 함수)
4. `src/lib/codef/codefConnectionStore.ts` — server_private 읽기/쓰기, cid 암복호화, 일일 카운트·lock 트랜잭션
5. `src/app/api/finance/cards/codef/connection/route.ts` — GET/POST/DELETE
6. `src/app/api/finance/cards/codef/sync/route.ts` — POST
7. `src/lib/codef/codefClient.test.ts`
8. `src/lib/codef/codefCardMapper.test.ts`
9. `src/app/api/finance/cards/codef/connection/route.test.ts`
10. `tests/rules/codefServerPrivate.test.ts`
env 추가(코드 아님, Vercel 설정): `CODEF_DATA_KEY`(필수), `CODEF_ENV`·`CODEF_PUBLIC_KEY`(선택 폴백).

**배치 2 — 화면 연결** · verify: `npm run harness`
1. `src/app/api/finance/cards/codef/sync/route.test.ts`
2. `src/hooks/finance/useCodefCardConnection.ts` — 상태 조회·연결·해제·동기화 fetch
3. `src/app/[lang]/finance/cards/components/CodefCardPanel.tsx` — 연결 상태 바 + 연결 모달(WIREFRAME §1·§2)
4. `src/app/[lang]/finance/cards/components/CardsContent.tsx` — `hasApiKey`(회사 문서 `apiKeys.card` 읽기) 제거 → 상태 API 기반, 목록은 항상 표시 + 폴백 업로드 유지
5. `src/app/[lang]/finance/cards/CardTransactionCard.tsx` — 취소/부분취소 배지, CANCELLED면 지출결의 버튼 숨김, 출처 배지(CODEF/엑셀/수동)
6. `src/hooks/useTaxFinance.tsx` — handleRunScraping 가짜 에러 제거 → sync 호출, 실패 토스트 폴백 유지
7. `src/locales/ko.json` 8. `src/locales/en.json` 9. `src/locales/ja.json` 10. `src/locales/zh.json` — 새 문구(i18n 게이트)

**배치 밖(별도 저장소, 사장님 승인 후)**: COBIL-admin `useSystemApi.ts`·`system-api/page.tsx`에 `codef_public_key`·`codef_env`·한도 입력, `system-config/route.ts` NON_SECRET에 `codef_env`·`codef_card_daily_sync_limit` 추가.
