# 코빌원 재구성 ADR (2026-11-06)

> 사장님 결정을 고정한다. 계약·설계는 이 문서와 어긋나면 안 된다. 바뀌면 해당 절 아래에 `status:` 를 단다.
> 근거 자료: `코빌원/_debate_arch/` (round1·2, pricing, cloud, cf, law, rt, auth, social, board, board_x)

## 1. 확정 결정
| # | 결정 | 근거 |
|---|---|---|
| D1 | 업무 상태의 유일한 원장은 **Supabase Postgres(서울)**. Firestore 는 읽기·쓰기 모두 쓰지 않는다 | 사장님 "db 는 호환 안 함, 포스그래로" |
| D2 | **새로 판다.** 스키마·API·권한은 새로 쓰고, 화면과 순수 계산 로직(세금·급여·4대보험 등)은 재사용한다 | 사장님 "오래 걸리면 전환 말고 새로 파" |
| D3 | **기존 데이터 이전 없음.** 허용되는 데이터 입력은 스키마 시드와 타 ERP 가져오기뿐이다 | 실사용자 0 |
| D4 | 운영 호스팅은 **Cloudflare**. Vercel 은 개발용. Workers 시험 빌드가 막히면 Cloudflare 앞단 + 서울 컨테이너로 간다(앱을 여러 Worker 로 쪼개지 않는다) | 사장님 결정, 번들 한도 64MiB |
| D5 | 로그인은 **Supabase Auth**(TOTP MFA). 카카오는 내장 제공자, 네이버는 커스텀 OIDC 또는 서버 흐름(시험으로 확정) | 사장님 결정 |
| D6 | 파일(사진·영상·문서)은 **R2**, Postgres 에는 메타데이터. 다운로드는 권한 검증 후 짧은 서명 URL | 사장님 결정 |
| D7 | 실시간은 **변경 신호 + 재조회**. 신호 전달은 Supabase Broadcast, 데이터는 소켓으로 보내지 않는다. 신호 함수는 하나로 감싸 교체 가능하게 | 사장님 "기능 확인하고 괜찮은 것" |
| D8 | 시점 복구는 초반 끔, 일일 백업 + 수동 백업 | 사장님 결정 |
| D9 | 타 ERP 가져오기는 **범용 엔진 필수**: 엑셀·CSV, 열 매핑, 검증, 미리보기, 부분 실패 재실행, 전체 되돌리기, 제품별 프리셋 | 사장님 "무조건, 넓게" |
| D10 | 대리접속은 새 구조에서 **완성**: 고객 승인 코드, MFA 재확인, 시간 제한, 읽기 전용 허용 목록, 민감 경로 차단, 화면 배너, 행위자·대상자 감사 | 사장님 "완성시켜" |
| D11 | 기능 범위는 **줄이지 않는다.** 이미 만든 모듈(영업·CRM·구매·재고·생산·MPS/MRP·외주·설비·품질·회계·예산·세무·인사·근태·급여·결재·그룹웨어·헬프데스크·AS·렌탈·환경안전·구독·AI·포털)은 모두 새 스키마에 자리를 둔다. 단순하게 만드는 건 구현 방식이지 범위가 아니다 | 사장님 "넓게", 메모리 keep-built-modules |
| D12 | 구독 세금계산서 자동 발행은 첫 유료 결제 직전 시작일을 지정한다 | 사장님 결정 |
| D13 | API 키 재발급은 사장님이 나중에 몰아서 한다. 그 전까지 개발은 가짜 키·로컬 DB 만 쓴다 | 사장님 지시 |

## 2. 데이터 규약 (모든 테이블)
- 신뢰 경계 및 2차 방어: **신뢰 경계는 API 서버, RLS 는 앱 코드 실수를 막는 2차 방어**이다. API 서버가 1차 검증을 마친 후 `SECURITY DEFINER` 함수 `app.begin_request(p_user_id, p_company_id, p_branch_id)`를 통해서만 트랜잭션 로컬 컨텍스트를 주입한다. 앱 롤이 임의의 `set_config`를 직접 호출해도 RLS는 신뢰하지 않으며, `begin_request`가 기록한 요청 행 id 및 검증 키(`app.ctx_verified`)를 검증하여 격리를 강제한다.
- 대리접속: 대리접속은 전용 함수 `app.begin_impersonation(세션 id)`로만 진입하며, 활성 세션 검증 후 관리자 MFA 및 행위자/대행자 감사 컨텍스트를 일괄 주입한다.
- 롤 분리 및 권한 최소화: 로그인 불가 소유자 롤 `cobil_owner`(스키마 및 모든 테이블 소유)와 로그인 앱 롤 `cobil_app`(`NOSUPERUSER NOBYPASSRLS NOCREATEROLE`)으로 분리한다. `cobil_app`은 원장·감사·확정 문서 테이블의 DELETE·TRUNCATE·TRIGGER 권한이 없으며, 권한(`permission_grant`)·멤버십(`membership`)·설정(`company_setting`) 테이블 쓰기는 전용 `SECURITY DEFINER` 관리 함수로만 수행한다.
- 회사 격리: 모든 업무 테이블에 `company_id`(불변 UUID). 회사코드·사업자번호는 바꿀 수 있는 속성
- 사업장(`tax_unit`)과 지점(`branch`)을 분리. 세금계산서·부가세는 사업장 단위. 지점 전배 이력은 `branch_transfer`로 보존.
- 식별자: UUIDv7 기본키. 사람용 문서번호는 회사·사업장·문서종류·연도별 순번 테이블(`document_sequence`)에서 트랜잭션으로 발급하며, 업무 테이블 유일키도 `(company_id, tax_unit_id, document_no)`로 범위를 일치시켜 사업장별 번호 중복을 원천 방지
- 금액: 단가는 `numeric(20,4)` 허용, 원화 공급가액·세액·합계 금액은 `bigint` 정수(원), 외화는 `numeric(20,4)` + 통화코드 + 환율 스냅샷(출처·기준일). 반올림 규칙은 회사 설정
- 시각: 사건 시각은 `timestamptz`, 회계일·근무일은 `date`(KST 기준)
- 전표: 확정 전표 생성 흐름은 DRAFT 생성 → 분개선 입력 → POSTED 확정으로 진행. 확정 후 수정 불가, 정정은 역분개. 분개선 필수, 차대 일치는 DB 제약(DEFERRED 트리거). 마감월 쓰기 금지는 DB에서 막는다
- 수불 및 재고: `stock_balance`(회사·품목·위치·LOT/시리얼, on_hand·reserved·hold) 테이블을 수불 게시 트리거가 같은 트랜잭션에서 `SELECT ... FOR UPDATE`로 행 잠금 후 직렬화 갱신한다. 가용량(`on_hand - reserved - hold`)이 음수가 되면 회사 설정(`allow_negative_stock`)이 허용하지 않는 한 예외를 발생시켜 동시 출고 경쟁을 원천 차단한다.
- 모듈 마감 가드: `module_closing_lock`을 재고 수불·급여·세금계산서·전표에 공통 가드 트리거로 연결하여 마감월의 데이터 변경을 일괄 차단한다.
- 세금계산서: `tax_invoice`는 발행(`ISSUED`) 전 거래처 사업자번호·상호·대표자·공급가액·법적 스냅샷(`legal_snapshot`)을 필수 검증하며, 발행 후 금액·당사자·스냅샷 수정 및 삭제를 DB 트리거로 전면 차단한다(수정은 수정세금계산서 새 행으로만 가능).
- 급여: `payroll_run`, `payroll_result`, `payroll_result_line`은 `FINALIZED`/`PAID` 확정 후 수정·삭제가 금지되며, `PAID` 전환 시 모든 수령 대상 사원의 계좌 암호문(`encrypted_bank_account`)을 필수 검증한다.
- 인사·근태 보강: 법정의무교육 신청을 `education_registration`으로 분리하여 수료 전 신청을 허용하고, 교대근무표/근무조 관리를 위해 `shift_pattern`과 `shift_assignment`를 추가한다.
- 백업 및 복구 검증: 일일 스냅샷 및 수동 백업 실행을 기록하는 `backup_run`과 복구 모의훈련 및 정합성 검증을 기록하는 `restore_drill`을 신설한다.
- 삭제: 업무 문서는 취소 상태로 보존. 물리 삭제는 보존 기간이 지난 파기 작업에서만
- 감사: 업무 테이블 변경 시 같은 트랜잭션에서 감사 행(`audit_event`)을 쓰는 공통 트리거(변경 전후 요약, `begin_request`의 요청 id·행위자)를 강제하며, 감사 기록 실패 시 업무 쓰기도 원자적으로 함께 실패(fail-closed)한다.
- 권한 및 RLS: `can(actor, action, resource)` 함수 하나. 직급 문자열이 아니라 회사별 등급표. 앱 접속 롤은 슈퍼유저·BYPASSRLS 금지(`NOSUPERUSER NOBYPASSRLS`). 모든 업무 테이블은 `FORCE ROW LEVEL SECURITY` 유지로 테넌트 격리 강제
- 보존·파기: 데이터 종류별 보존표(`law_codex.md`), 해지 시 반출 기간 후 파기. 파기 워크플로는 요청→승인→실행→기록 4단계. 세무사 확인 항목 3개는 확인 전까지 파기 안 함
- 이름: 테이블·열은 snake_case 단일 표기. 설정은 한 테이블(`company_setting`)
- 기능 유지: 대리접속 테이블 3개, CRP(능력소요계획), 금형·설비 관리, AI 기록(프롬프트 원문 저장 여부는 회사 설정 opt-in)은 유지
- 외부 연동: 큐·예약 작업은 Postgres outbox 테이블 + 예약 실행기 경유. 전자세금계산서 전송 이력(`tax_transmission_attempt`)도 outbox와 직접 연결

## 3. 실행 규약
- 쓰기는 API 공통 래퍼만 통과: 인증 → `app.begin_request` 트랜잭션 컨텍스트 주입(검증 키 발급) → 권한 → 업무 DML + 공통 감사 트리거 → 신호
- 신뢰 경계는 API 서버, RLS 는 앱 코드 실수를 막는 2차 방어선으로 역할 분담
- Hyperdrive 는 트랜잭션 풀링만 지원: 세션 상태 금지, 회사 ID 는 `begin_request`를 통해 트랜잭션 안에서만, LISTEN/NOTIFY 금지
- 큐·예약 작업은 Postgres outbox 테이블 + 예약 실행기. 외부 연동(팝빌·포트원·홈택스)은 outbox 경유
- 시험: 로컬 Postgres + 실제 HTTP 호출 시험이 기본. SDK 목 시험을 늘리지 않는다
- 런타임 전용 기능 금지(Vercel·Cloudflare 어느 쪽에도 묶이지 않게)

## 4. 열린 질문 (시험·조사로 닫는다)
- Workers 시험 빌드 결과(번들 크기, `src/proxy.ts` 미들웨어, exceljs)
- 네이버 OIDC 지원 여부(조사 결과가 엇갈림)
- 세무사 확인 3개(전표 기산점, 전자세금계산서 단서, 급여 보존)
- Hyperdrive 와 RLS 를 함께 쓸 때 회사 ID 주입 방식의 실제 동작(안티는 SET LOCAL 잔류 결함을 주장, 시험으로 확인)
