# 은행 거래내역 자동수집 — SPEC

> ## ★ 개정 2026-11-04 (결정 D12): 기본 공급자 = **팝빌 계좌조회(EasyFinBank)**. 아래 §1~§2 의 CODEF 내용은 "대안 공급자" 로만 남긴다.
> | 항목 | 팝빌 계좌조회 기준 |
> |---|---|
> | 계좌 등록 | 팝빌 `RegistBankAccount`(사업자번호·은행코드·계좌번호·조회 비밀번호/인증) — **결제 확정(ADDON-1) 후에만** 호출, 등록 시 정액제(계좌당 월, 원가 5,000원) 시작 |
> | 해지 | `CloseBankAccount`(사업자번호·은행코드·계좌번호) — 옵션 해지·계좌 해제 시 |
> | 거래 조회 | `RequestJob`(계좌·기간) → `GetJobState` → `Search`(페이지) — 홈택스 수집과 같은 비동기 작업 패턴(HTAX-1 의 폴링 코드 재사용) |
> | 정액제 상태 | `GetFlatRateState`(계좌 단위) — 관리자 F1·F3 표시 |
> | 공급자 추상화 | `BankCollectProvider { registerAccount, closeAccount, requestJob, getJobState, search }` — 팝빌 구현(기본) + CODEF 구현(대안, 기존 `src/lib/codef/*` 재사용) + 목. 매퍼는 둘 다 `bankRowNormalize` 입력 형태로 |
> | 키 | 세금계산서·홈택스와 **같은 팝빌 키**(ADM-F0 레지스트리 팝빌 섹션) — 은행 전용 키 없음 |
> | 동의·약관 | CODEF 동의 문구 대신 팝빌 재수탁 문구(DPA 부속서 2 에 팝빌 행 추가 — D8: 공지 생략, 문구 갱신) |
> 정확한 함수·필드명은 팝빌 개발자 문서(easyfinbank 레퍼런스)로 구현 시 확인. §3~§6(데이터·API·비밀·시험)은 공급자와 무관하게 그대로 적용 — API 경로만 `/api/finance/bank/codef/*` → **`/api/finance/bank/auto/*`**.


## 1. 재사용 (새로 만들지 않는 것)
| 부품 | 위치 | 쓰임 |
|---|---|---|
| CODEF 토큰·요청·오류 매핑·RSA 암호화 | `src/lib/codef/codefClient.ts` | 그대로 |
| 연결 저장(connectedId 암호화) | `src/lib/codef/codefConnectionStore.ts` | 은행 기관을 같은 문서의 기관 목록에 추가 |
| 동의 | `src/lib/codef/codefConsent.ts` | 동의 문구에 "은행 계좌 거래내역" 항목 추가(버전 올림) |
| 기관 코드 | `src/lib/codef/codefOrganizations.ts` | 은행 기관 코드 표 추가(CODEF 문서 기준 — 구현 시 확인) |
| 정규화·중복 | `src/lib/bank/bankRowNormalize.ts`(지문 해시 + 같은 지문 순번) | CODEF 응답 → 엑셀 행과 **같은 입력 형태**로 바꾼 뒤 그대로 통과 |
| 저장·매칭·전표 | `Companies/{cc}/BankTransactions`, `transactions/{matchOps,journalOps}.ts` | 그대로 |
| 일 동기화 횟수 제한 | `codefConnectionStore.ts:144-168` `dailyLimit` | 은행도 같은 카운터(기관별) |

## 2. CODEF 호출 (구현 시 CODEF 개발자 문서로 경로·필드 재확인)
- 계좌 목록: 법인 은행 "보유계좌 조회" 상품.
- 거래내역: 법인 은행 "수시입출 거래내역 조회" 상품 — 입력 `organization, account, startDate, endDate(YYYYMMDD KST), orderBy`, 출력 거래일시·적요·입금·출금·잔액·거래점.
- 응답 정규화 `codefBankMapper.ts`: CODEF 필드 → `bankRowNormalize` 입력 `{date, time, description, deposit, withdrawal, balance, counterparty?}`. 금액 문자열 → 정수(원), 날짜 KST.

## 3. 데이터
- 연결 문서(기존 카드 연결 문서 확장): `organizations:[{code, kind:'CARD'|'BANK', connected_at, ...}]` — 기존 카드 필드 호환 유지(kind 없으면 CARD).
- 계좌 매핑 `Companies/{cc}/BankAccounts/{id}`(기존 `bank/accounts` 가 쓰는 컬렉션 확인) 에 `codef:{organization, account_masked, enabled}` 추가.
- 거래: 기존 `BankTransactions` + `source:'EXCEL'|'CODEF'`, `codef_tx_ref?`(중복 판정엔 쓰지 않음 — 엑셀과 같은 지문 유지).

## 4. API (전부 `verifyUser` + 회사 일치 + 카드 연동과 같은 권한, 오류는 `mapCodefError` 표)
| 메서드·경로 | 동작 |
|---|---|
| GET `/api/finance/bank/codef/connection` | 은행 기관 연결 상태·계좌 목록(마스킹) |
| POST `/api/finance/bank/codef/connection` | 기관 추가(비밀번호는 RSA 암호화 후 CODEF 로만, 저장 0) |
| DELETE `/api/finance/bank/codef/connection?organization=` | 기관 해제 |
| PUT `/api/finance/bank/codef/accounts` | 수집할 계좌 선택·기존 계좌 매핑 |
| POST `/api/finance/bank/codef/sync` `{account_ids, from, to}` | 기간 ≤ 92일, 일 횟수 제한, 결과 `{fetched, inserted, duplicates}` (`maxDuration` 300) |
- 순서: ① 유료 옵션 없음 403 `ADDON_REQUIRED`(`docs/design/integration-addons/` — 사장님 결정 2026-11-04: 유료 옵션, 계좌당 월) ② 키 없음 409 `PROVIDER_NOT_CONFIGURED` ③ 연결 없음. 약관 문구는 갱신만(고객 없어 공지 생략 — 결정 2026-11-04), 기능 플래그 없이 옵션으로 켠다.
- **수집 경로 재검토:** 팝빌 계좌조회(월 5,000원/계좌)로 하면 세금계산서·홈택스와 업체 1곳으로 통일된다. CODEF 견적 비교 후 결정(open) — 매퍼만 바꾸면 되게 `BankCollectProvider` 추상화로 구현.
- 연동센터(`integrationStatus.ts`) `bank` 행: 키+연결+계좌 ≥1 → `CONNECTED '자동 수집'`, 그 외 `MANUAL '엑셀 업로드'`.

## 5. 비밀·감사
비밀번호·인증서 저장 0, connectedId 는 기존 AES-256-GCM, 로그에 계좌번호는 끝 4자리. 연결·해제·동기화는 감사로그.

## 6. 시험 (CODEF HTTP 는 `global.fetch` 목 — 실제 호출 0)
매퍼(금액·날짜 KST·부호), **엑셀과 자동수집 동일 거래 → 1건**, 같은 날 같은 금액 2건(순번 구분), 기간 92일 초과 400, 일 제한 429, 키 없음 409, 플래그 꺼짐 403, 비밀번호 미저장, 기존 카드 연결 문서 호환(kind 없는 기관 = CARD).

## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·감사·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
