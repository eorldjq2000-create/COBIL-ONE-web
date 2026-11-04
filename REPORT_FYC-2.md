# REPORT_FYC-2: 연말 결산 API (점검·시작·확정·재오픈)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/finance/monthLock.ts` (144줄): 기존 100줄 동작 불변 유지 + `AccountingYearClosedError` 및 `assertYearOpen` 연 단위 잠금 검사 헬퍼 추가
- `src/services/finance/yearClose/types.ts` (39줄): 서비스 반환 타입 정의
- `src/services/finance/yearClose/yearCloseCommon.ts` (79줄): 파라미터 파싱 및 데이터 로딩 공통 유틸
- `src/services/finance/yearClose/yearCloseQuery.service.ts` (74줄): 점검표 및 손익대체/이월 미리보기 서비스
- `src/services/finance/yearClose/yearCloseStart.service.ts` (62줄): 결산 시작(CLOSING 상태 전이 및 WORM 감사로그) 서비스
- `src/services/finance/yearClose/yearCloseExecute.service.ts` (159줄): 결산 확정(단일 트랜잭션, 멱등키 claimInTx/recordInTx, 손익대체·이월 전표 상수 쓰기, 12개월 잠금, WORM 감사로그) 서비스
- `src/services/finance/yearClose/yearCloseReopen.service.ts` (151줄): 결산 재오픈(master 전용, 사유 필수, 역분개 전표 생성, 12월 잠금 해제, reopen_history 보존, WORM 감사로그) 서비스
- `src/services/finance/yearClose/index.ts` (6줄): 서비스 export
- `src/services/finance/yearClose/yearClose.service.test.ts` (130줄): 점검표 조회 및 결산 시작 테스트
- `src/services/finance/yearClose/yearCloseExecute.service.test.ts` (164줄): 결산 확정 단일 트랜잭션 및 멱등키 replay 테스트
- `src/services/finance/yearClose/yearCloseReopen.service.test.ts` (171줄): 결산 재오픈 권한/역분개/잠금해제 및 assertYearOpen 테스트
- `src/app/api/finance/year-close/[year]/checklist/route.ts` (62줄): GET 점검표 API 라우트
- `src/app/api/finance/year-close/[year]/check/route.ts` (41줄): GET 점검표 별칭(alias) 라우트
- `src/app/api/finance/year-close/[year]/start/route.ts` (77줄): POST 결산 시작 API 라우트
- `src/app/api/finance/year-close/[year]/close/route.ts` (106줄): POST 결산 확정 API 라우트
- `src/app/api/finance/year-close/[year]/reopen/route.ts` (77줄): POST 결산 재오픈 API 라우트
- `src/app/api/finance/year-close/yearCloseApi.test.ts` (166줄): 4개 API 엔드포인트 통합 테스트

## 2. 핵심 구현 아키텍처
1. **단일 트랜잭션 결산 확정 (`executeYearClose`)**:
   - `claimInTx`를 통한 멱등성 보장 (동일 키 재요청 시 추가 전표 생성 없이 이전 응답 replay).
   - 계정별 집계 전표로 손익대체 1전표, 기수이월 1전표를 생성하여 트랜잭션 쓰기 수를 상수(16건)로 엄격히 유지 (Firestore 500 쓰기 한도 여유).
   - 12개월 `AccountingLocks` 일괄 잠금 및 `FiscalYears/{YYYY}` CLOSED 상태 갱신.
2. **대표(master) 전용 재오픈 및 역분개 (`reopenYearClose`)**:
   - `userData.role === 'master' || userData.is_master`만 허용 (admin 등 타 역할 403 차단).
   - 재오픈 사유 필수 검증.
   - 대체/이월 전표에 대해 `buildReversalEntry`를 통한 역분개 전표 발행.
   - SPEC §3에 따라 잠금 해제는 12월만 수행(나머지 월은 사용자가 수동 관리).
   - `reopen_history` 배열에 이력 영구 보존.
3. **보안 게이트 및 감사로그**:
   - `verifyUser`, `checkModuleEntitlement('finance')`, `checkViewPermission` / `checkWritePermission`, 지점 스코프 적용.
   - 모든 결산 단계에 `logWORMEvent`를 통한 위변조 방지 감사로그 기록.
   - API 라우트에 `error-leak-guard` 위반 코드 없음 (`error.message` 노출 방지).

## 3. verify 실제 출력 및 검증 결과
- Vitest (`npx.cmd vitest run src/lib/finance/yearClose src/app/api/finance/year-close src/services/finance/yearClose`):
  ```
  Test Files  6 passed (6)
       Tests  28 passed (28)
    Duration  2.80s
  ```
- ESLint (`npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/finance/yearClose src/app/api/finance/year-close src/services/finance/yearClose src/lib/finance/monthLock.ts`): exit code 0 (경고 0건)
- Error Leak Guard (`node scripts/harness/error-leak-guard.mjs`):
  ```
  [Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
  [Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
  ```
- Line Guard (`wc -l <= 199`): 작업 대상 모든 파일 175줄 이하 (기준선 0건 유지)

## 4. 새 문구 키 (i18n)
- 백엔드 계산 함수, 서비스 및 API 라우트로 구성되어 UI용 `t('...')` 문구 키 신규 생성 없음.

## 5. 못 한 항목
- 없음 (SPEC §3, §4 요구사항 및 단일 트랜잭션, 멱등키, 재오픈 역분개 전부 완료)

## 6. 범위 밖이라 안 고친 발견 사항
- `src/components/landing-v2/` 및 `src/app/[lang]/portal/account/page.tsx`는 병행 작업 중인 타 모듈(UX-3)의 산출물로, owns 범위 밖이므로 수정하지 않음.
