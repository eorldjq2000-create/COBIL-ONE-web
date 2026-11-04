# PRD — 전자세금계산서 실발행 흐름 연결 (TI-3)

> 설계 폴더: `docs/design/tax-invoice-issue/` (PRD · SPEC). 새 화면(라우트)·새 컬렉션이 없는 기존 화면 확장이라 FLOW·WIREFRAME 은 생략한다.
> 선행 배치: TI-1(순수 함수·스키마), TI-S1(지점 격리), TI-2a(공급자 인터페이스·목·키 복호화), TI-2b(팝빌 REST 어댑터).

## 1. 문제

- 세무 화면(`/finance/tax-finance`)의 "세금계산서 대장 등록"은 `Companies/{cc}/TaxInvoices` 에 `status: ISSUE_PENDING` 한 줄만 남긴다. 국세청에는 아무것도 가지 않는다.
- 저장 직후 "전자세금계산서 발행 연동 준비 중" 토스트만 뜨고, 관리자가 팝빌 키를 넣어도 달라지는 것이 없다.
- 팝빌 어댑터·목·상태 전이·발행 기한·수정 사유 계획 등 부품은 `src/lib/finance/taxInvoice/` 에 시험까지 끝나 있지만 아무 데서도 호출되지 않는다.

## 2. 사용자

| 사용자 | 하는 일 |
|---|---|
| 재무 쓰기 권한자(대표·admin·`canWriteFinance`) | 저장된 매출 세금계산서를 발행 · 수정발행 · 발행취소 · 상태 새로고침 |
| 재무 열람자 | 상태 배지(발행 확인 중 / 국세청 전송 대기 / 전송 완료 / 실패 / 취소) 확인 |
| 운영자(COBIL-admin) | `system_config/global_apis` 에 팝빌 LinkID·암호화 SecretKey·모드 입력 — 이 배치는 읽기만 한다 |

## 3. 목표

1. 키가 들어오는 순간 별도 배포 없이 실발행이 동작한다(운영 서버 + `popbill_mode` test/live + 키).
2. 키가 없으면 **절대로 성공처럼 보이지 않는다**: 서버는 `PROVIDER_NOT_CONFIGURED` 를 돌려주고 화면은 "자동 발행 미연결 — 홈택스에서 직접 발행 후 대장 기록" 대체 문구를 보여준다.
3. 정발행 · 수정발행(6대 사유) · 발행취소(국세청 전송 전) · 상태 새로고침 · 상태 동기화 크론.
4. 같은 요청을 두 번 보내도 한 번만 발행된다(Idempotency-Key). 결과 불명(타임아웃)은 실패로 단정하지 않고 "발행 확인 중"으로 두고 조회로 확정한다.
5. 기한 지난(확정신고 기한 경과, EXPIRED) 발행과 중복 의심 발행은 서버가 막는다(중복은 사용자 확인 후 진행 가능).
6. 연동센터 `tax_invoice` 줄이 "자동 발행 연결됨 / 시험 모드 / 수동" 을 사실대로 표시한다.

## 4. 범위 밖

- 역발행(매입 요청) · 역발행 취소 — 어댑터가 `NOT_IMPLEMENTED`. 매입 계산서는 발행 버튼을 보여주지 않는다.
- 팝빌 회원가입 · 공동인증서 등록 팝업 · SSO — 어댑터가 `NOT_IMPLEMENTED`. 운영자가 팝빌 사이트에서 직접 한다.
- 품목 여러 줄 입력 UI — 이번에는 "공급가액 1줄" 로 발행한다(품목명만 입력).
- 부가세 신고서(`vatLedgerRows`)의 취소분 제외 · 공휴일 API 실패 시 재판정 — TI-4.
- 포인트 차감(코인) 연동 · 웹훅 이벤트 추가.

## 5. 성공 기준

- 키 없음: 발행 버튼 → `PROVIDER_NOT_CONFIGURED` 안내, 문서 상태 변화 0.
- 목(개발·프리뷰): 발행 → `ISSUED` + 배지 "시험 발행", 새로고침 → `nts_status` 진행.
- 운영 + 키: 발행 → 팝빌 `registIssue` 1회, 재시도해도 1회.
- 시험: `npx vitest run src/lib/finance src/app/api/finance src/app/api/cron src/lib/integrations` 통과.
