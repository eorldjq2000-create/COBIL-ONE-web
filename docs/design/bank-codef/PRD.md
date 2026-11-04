# 은행 거래내역 자동수집(CODEF) — PRD

## 왜
- 지금 은행 거래는 **엑셀 업로드만**(`src/lib/bank/bankLayoutDetect.ts`·`bankRowNormalize.ts` → `Companies/{cc}/BankTransactions`, 화면 `src/app/[lang]/finance/bank`). 연동센터에 `bank: MANUAL '엑셀 업로드'`(`src/lib/integrations/integrationStatus.ts`).
- 카드는 CODEF 로 자동 수집이 완성돼 있다(`src/lib/codef/*`, `src/app/api/finance/cards/codef/{connection,sync}`, 설계 `docs/design/card-scraping/`). 같은 계약·키·연결 구조로 은행을 붙인다.
- 사장님 결정 D1: CODEF 키는 나중에 관리자 화면(ADM-F0)에서 입력 → 코드는 키만 넣으면 바로 동작.

## 사용자
대표·회계 담당(재무 쓰기 권한 — 카드 연동과 같은 권한 기준).

## 범위
1. 은행 연결: 기관 선택(법인 계좌 지원 은행) → 인증서/아이디 방식(CODEF 가 지원하는 방식) → **카드와 같은 connectedId 에 기관 추가**.
2. 계좌 목록 조회 → 수집할 계좌 선택(기존 `bank/accounts` 계좌와 연결 — 계좌번호 끝 4자리로 매칭 제안).
3. 수동 동기화(기간 지정, 최대 3개월) → **엑셀 업로드와 같은 정규화·중복 판정**으로 `BankTransactions` 저장 → 기존 매칭·전표 화면(`matchOps`·`journalOps`)이 그대로 동작.
4. 연결 해제(CODEF 기관 삭제 + 저장된 거래는 유지).

## 범위 밖
정기 자동 수집(카드도 v1 미구현 — 같은 시점에 함께, F4 크론 헬퍼 이후), 이체 실행(조회만), 개인 계좌.

## 성공 기준
- 같은 거래를 엑셀과 자동수집으로 두 번 넣어도 **1건**(같은 지문 해시).
- 키 없음 → `PROVIDER_NOT_CONFIGURED` + "엑셀 업로드로 반영하세요" 안내(가짜 성공 0).
- 계좌 비밀번호·인증서 비밀번호는 저장 0(CODEF 공개키 암호화 후 전송만 — 카드와 같음).

## 결정 (2026-11-04)
- **유료 부가 옵션(계좌당 월 정액)** — `docs/design/integration-addons/PRD.md`. 약관 문구는 갱신만, 공지 생략(실고객 없음).

## (이전) 결정 필요
- **처리위탁 약정·개인정보처리방침 문구:** 부속서 2 재수탁자 표의 CODEF 항목이 "카드 자동 수집 시"로만 되어 있다(`src/lib/legal/dpaText.ts`). 은행 추가 시 "카드·은행 거래내역 자동 수집 시"로 바꾸고 **제5조② 에 따라 7일 전 공지**가 필요하다. 문구 변경 승인 전에는 이 기능을 기능 플래그로 꺼 둔다.
