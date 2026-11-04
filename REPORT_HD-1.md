# REPORT HD-1 — 사내 헬프데스크 백엔드 코어 및 API

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/app/api/helpdesk/**`
- `src/services/helpdesk/**`
- `src/lib/helpdesk/**`
- `REPORT_HD-1.md`

### 실제 생성 파일 (전체 <= 199행 준수):
- `src/lib/helpdesk/types.ts` (140줄) — 헬프데스크 티켓 상태/우선순위/분류, SLA 상태, 댓글, 이력, 정산 항목, 만족도 평가 모델 타입
- `src/lib/helpdesk/constants.ts` (61줄) — 분류/우선순위/상태 한글 라벨, 우선순위별 기본 SLA 영업시간(긴급 4h, 높음 8h, 보통 24h, 낮음 40h), 기본 FAQ 목록
- `src/lib/helpdesk/ticketTransitions.ts` (32줄) — 상태 전이 순수 함수 (`canTransitionTicket`, `assertValidTransition`)
- `src/lib/helpdesk/slaCalculator.ts` (121줄) — KST(Asia/Seoul) 평일 영업시간(09:00~18:00) 기반 SLA 기한 계산 및 실시간 상태(MET, ON_TRACK, APPROACHING, BREACHED) 판정 순수 함수
- `src/lib/helpdesk/costCalculator.ts` (20줄) — 부품/대여/정산 비용 공급가액, VAT 10% 원단위 절사(`Math.floor`), 합계 계산 순수 함수
- `src/services/helpdesk/ticketNumber.ts` (45줄) — 트랜잭션 지원 채번 서비스 (`HD-0021` 포맷 호환)
- `src/services/helpdesk/ticketCreateService.ts` (87줄) — 티켓 신규 접수, SLA 자동 산출, 초기 이력 기록 및 WORM 감사로그 연동
- `src/services/helpdesk/ticketLifecycleService.ts` (187줄) — 담당자 배정, 상태 전이(`IN_PROGRESS`, `RESOLVED`, `REOPENED`, `CANCELLED`), 댓글 append-only 추가 서비스
- `src/services/helpdesk/ticketCloseService.ts` (144줄) — 만족도 평가 기록, 정산 비용 `assertMonthOpen` 회계 마감 검증, 회계 분개(`JournalEntries`) 연동 및 종결 처리
- `src/services/helpdesk/ticketQueries.ts` (118줄) — 지점 스코프(`branch_uid`), 상태, 분류, 우선순위, 검색어 필터링 목록 및 실시간 SLA 초과 집계 통계
- `src/services/helpdesk/faqService.ts` (29줄) — 사내 자주 묻는 질문(FAQ) 조회 및 기본값 반환 서비스
- `src/services/helpdesk/index.ts` (7줄) — 헬프데스크 서비스 통합 export 모듈
- `src/services/helpdesk/testDbHelper.ts` (78줄) — 테스트 전용 mock Firestore 트랜잭션 헬퍼
- `src/app/api/helpdesk/tickets/route.ts` (117줄) — GET(티켓 목록 조회), POST(티켓 접수 등록)
- `src/app/api/helpdesk/tickets/[id]/route.ts` (40줄) — GET(단일 티켓 상세 조회)
- `src/app/api/helpdesk/tickets/[id]/assign/route.ts` (60줄) — POST(담당 엔지니어/스태프 배정)
- `src/app/api/helpdesk/tickets/[id]/status/route.ts` (65줄) — POST(처리 상태 변경)
- `src/app/api/helpdesk/tickets/[id]/close/route.ts` (100줄) — POST(종결, 만족도 평가 및 회계 정산)
- `src/app/api/helpdesk/tickets/[id]/comments/route.ts` (58줄) — POST(댓글 및 내부 메모 등록)
- `src/app/api/helpdesk/stats/route.ts` (35줄) — GET(대시보드 지표 통계)
- `src/app/api/helpdesk/faq/route.ts` (29줄) — GET(자주 묻는 질문 목록)
- `src/lib/helpdesk/ticketTransitions.test.ts` (46줄) — 상태 전이 허용/거부 순수 함수 단위 테스트
- `src/lib/helpdesk/slaCalculator.test.ts` (75줄) — KST 영업시간 및 주말 건너뜀 SLA 계산 단위 테스트
- `src/lib/helpdesk/costCalculator.test.ts` (35줄) — 공급가액 및 VAT 계산 단위 테스트
- `src/services/helpdesk/ticketService.test.ts` (157줄) — 채번, 배정, 전이, 댓글, 종결 및 회계 마감 잠금 거부 단위/통합 테스트
- `src/app/api/helpdesk/helpdeskApi.test.ts` (179줄) — 헬프데스크 전체 API 라우트 통합 테스트

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 및 통합 테스트 (Vitest)
```bash
npx.cmd vitest run src/lib/helpdesk src/services/helpdesk src/app/api/helpdesk
```
- 결과: **5 passed (5), 28 tests passed (28)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/helpdesk src/services/helpdesk src/app/api/helpdesk
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 코드 길이 제한 (line-guard)
- 모든 생성 파일 최대 187줄 (기준선: 199줄 이하 엄격 준수)

### 4) KST 가드 (kst-guard)
```bash
node scripts/harness/kst-guard.mjs
```
- 결과: `[kst-guard] 실측치: A=82, B=2, C=1 / 기준선: A=82, B=2, C=1 PASS`
- 종료 코드: `0`

### 5) 에러 누출 가드 (error-leak-guard)
```bash
node scripts/harness/error-leak-guard.mjs
```
- 결과: `[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94) PASS`
- 종료 코드: `0`

## 3. 세부 설계 및 계약 이행 내용

1. **상태 전이 제어 (`ticketTransitions.ts`)**:
   - `OPEN` -> `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `CANCELLED`
   - `ASSIGNED` -> `IN_PROGRESS`, `RESOLVED`, `CANCELLED`
   - `IN_PROGRESS` -> `RESOLVED`, `ASSIGNED`, `CANCELLED`
   - `RESOLVED` -> `CLOSED`, `REOPENED`
   - `REOPENED` -> `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `CANCELLED`
   - `CLOSED`, `CANCELLED`는 최종 종결 상태로 역방향 전이 원천 차단.
2. **KST 영업시간 기반 SLA 계산 (`slaCalculator.ts`)**:
   - KST(Asia/Seoul) 평일 09:00~18:00 (1일 9영업시간) 기준으로만 SLA 기한을 가산.
   - 18:00 이후 접수 건은 익영업일 09:00으로 롤오버, 주말(금요일 18시 이후 ~ 일요일) 접수 건은 월요일 09:00부터 기산.
   - 남은 기한에 따라 `MET`, `ON_TRACK`, `APPROACHING` (2시간 이내), `BREACHED` (초과)를 실시간 판정.
3. **불변 이력 및 댓글 (Append-only)**:
   - 댓글 및 상태 전이 이력은 기존 데이터를 덮어쓰지 않고 타임스탬프와 작업자 정보를 배열 하단에 순차 추가(append).
4. **회계 연동 및 월 마감 잠금 검증 (`ticketCloseService.ts`)**:
   - 정산 비용(장비 대여, 부품 실비 등) 발생 시 `assertMonthOpen`을 호출하여 회계 월 마감 여부 사전 검증. 마감 월인 경우 `AccountingMonthLockedError` (409)로 거부.
   - 재무 구독 활성화 시 미수금(120), 서비스매출(411), 부가세예수금(255) 분개 전표 자동 생성.
5. **감사로그 연동 (`logWORMEvent`)**:
   - 티켓 생성, 배정, 전이, 종결 시 WORM 감사 추적 로그를 기록하여 규정 준수 보장.
