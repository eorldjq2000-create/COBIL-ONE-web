# PRD — 법인카드 승인내역 자동 수집 (CODEF)

> 작성 2026-09-25 · 대상 앱 MY-DB(고객 ERP) · 상태: 설계 초안(구현 전)
> 짝 문서: SPEC.md(구현 명세) · FLOW.md(흐름) · WIREFRAME.md(화면) · REVIEW.md(위험·질문)

## 1. 한 줄 요약
고객사가 자기 카드사 **아이디/비밀번호로 한 번 연결**하면, 코빌원이 CODEF(헥토데이터)를 통해
법인카드 승인내역을 가져와 기존 `CardTransactions`에 쌓는다. 엑셀 업로드·수동 1건 등록은 그대로 둔다.

## 2. 왜 하는가
- 지금은 카드사 포털에서 엑셀을 내려받아 올려야 한다(`/api/finance/fallback`, MANUAL_CARD). 매달 반복이고 누락이 난다.
- 화면에는 이미 "스크래핑" 버튼이 있지만 `useTaxFinance.handleRunScraping`은 **무조건 에러를 던지는 가짜**다.
- 관리자 앱에는 CODEF 키 입력칸(`codef_card_client_id/secret`)과 `card_enabled` 토글이 이미 있다. 받는 쪽만 없다.

## 3. 사장님 결정(고정 전제)
| 항목 | 결정 |
|---|---|
| 계약 | 코빌원 **공용 CODEF 계약 1개**. 키는 관리자 앱이 `system_config/global_apis`에 저장 |
| 고객사 몫 | 화면에서 **자기 카드사 계정만** 연결(CODEF connectedId 방식) |
| 환경 | **샌드박스로 시작**, 설정값만 바꿔 데모→정식 전환(코드 수정 없음) |
| 폴백 | 엑셀 업로드(`cardProcessor.ts`)·수동 등록(`finance/cards/manual`) **유지** |

## 4. 사용자와 시나리오
- **재무 담당자(권한 7 이상 / admin / master)**: 카드사 선택 → 아이디·비밀번호 입력 → 연결 → "지금 동기화".
- **일반 직원**: 변화 없음(카드 내역 읽기 권한도 기존 규칙 그대로 7 이상).
- **코빌원 운영자(관리자 앱)**: 키·환경·일일 한도·긴급 차단(kill switch)만 만진다. 고객 카드 비밀번호는 절대 못 본다.

## 5. 범위
**포함(v1)**
- 카드사 계정 연결/해제(아이디 로그인, 기관별 추가 입력칸 — 신한·롯데 로그인구분, 현대 카드번호·카드비밀번호).
- 수동 동기화 버튼 + 마지막 동기화 시각·결과 표시.
- 승인·취소·부분취소 반영, 기존 내역과 중복 제거, KST 표기.
- 회사별 하루 동기화 횟수 제한, 긴급 차단, 감사 로그.

**제외(v1) — 이유**
- 공동인증서 로그인: 브라우저에서 der/key 파일을 올려야 하고 CODEF 인증서 전송 서비스 계약이 따로 필요. 수요 확인 후.
- 자동 정기 수집(cron): CODEF 문서가 "배치형 호출은 이용 제한될 수 있음"이라 경고. 수동 사용량을 본 뒤 켠다(SPEC §9).
- 은행 계좌 거래내역(`codef_bank_*`): 같은 뼈대로 후속.
- 청구내역·보유카드·한도 조회.

## 6. 성공 기준(측정 가능)
1. 샌드박스에서 연결 → 동기화 → `CardTransactions`에 CODEF 문서가 생기고, **같은 동기화를 두 번 해도 문서 수가 늘지 않는다**.
2. 카드 비밀번호가 Firestore·로그·응답 어디에도 남지 않는다(테스트로 단언, SPEC §10).
3. connectedId가 클라이언트 SDK로 읽히지 않는다(rules 테스트로 단언).
4. kill switch `codef_finance=false`면 서버가 CODEF를 한 번도 호출하지 않는다(호출 0회 단언).
5. 엑셀 업로드·수동 등록 경로가 기존 테스트 그대로 통과.
6. `npm run harness` exit 0.

## 7. 비용·제약
- 데모(Developer) 등급은 **하루 100회** 한도(CF-00012). 샌드박스는 무제한이지만 고정 응답만 준다.
- 정식 과금은 계약 단가(건당) — 단가 미확인, REVIEW 질문 1.
- CODEF 승인내역 API 타임아웃 300초. Vercel 함수 최대 실행시간이 이를 제한한다(REVIEW 위험 R4).

## 8. 출처
- 승인내역 API: https://developer.codef.io/products/card/common/b/approval
- 계정 등록/삭제: https://developer.codef.io/common-guide/connected-id/register · …/delete
- REST·토큰·키 종류: https://developer.codef.io/common-guide/rest-api
- 호스트 등급·한도: https://developer.codef.io/common-guide/glossary
- 오류코드: https://developer.codef.io/common-guide/error-code
- 공식 SDK(도메인·RSA 방식): https://github.com/codef-io/easycodefpy
