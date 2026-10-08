# REPORT — CRM2 리드 상태 변경·삭제·고객 전환

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/sales/crm/leads/route.ts` (수정): GET is_deleted 제외 필터링, POST is_deleted: false 추가 (165줄)
- `src/app/api/sales/crm/leads/[id]/leadMutations.ts` (신규): Zod 상태 스키마, 페이로드 빌더, 고객사 매핑 및 유효성 검증 순수 함수 (115줄)
- `src/app/api/sales/crm/leads/[id]/route.ts` (신규): PATCH 상태 변경, DELETE 소프트 삭제, POST ?action=convert 원자적 고객 전환 트랜잭션 (131줄)
- `src/app/api/sales/crm/leads/[id]/route.test.ts` (신규): 엄격 트랜잭션 목 기반 12개 시나리오 단위 테스트 (192줄)
- `src/components/sales/frames/crm/CrmLeadsTab.tsx` (수정): canWrite/onRefresh 지원, 상태 select 및 PATCH 연동, 고객 전환/삭제 버튼 및 confirm 처리 (153줄)
- `src/components/sales/frames/SalesCrmFrame.tsx` (수정): 225행 canWrite, onRefresh 프롭스 전달 (247줄, 줄 수 증가 0)
- `REPORT_CRM2.md` (신규): 작업 결과 및 검증 리포트

## 2. verify 명령 실제 실행 결과 및 exit code
- **명령**:
  ```bash
  cmd.exe /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/sales/crm/leads src/components/sales/frames/crm/CrmLeadsTab.tsx src/components/sales/frames/SalesCrmFrame.tsx && npx vitest run src/app/api/sales/crm src/components/sales && node scripts/harness/line-guard.mjs"
  ```
- **Exit Code**: 0 (성공)
- **끝 10줄 출력**:
  ```text
  [Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
  [Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

   RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-crm2

   Test Files  8 passed (8)
        Tests  66 passed (66)
     Start at  06:30:56
     Duration  2.20s (transform 831ms, setup 0ms, import 9.87s, tests 175ms, environment 3ms)

  [Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

## 3. 항목별 결과
1. **GET 삭제 필터 및 POST is_deleted 플래그**:
   - `leads/route.ts` GET 시 `.filter((l: any) => l.is_deleted !== true)` 적용
   - POST 등록 시 `is_deleted: false` 레코드 주입
2. **[id]/route.ts & leadMutations.ts**:
   - 인증(verifyUser) → company_code(400) → sales 모듈 구독(403) → canWriteCrm(403) → id(400) → 리드 조회/is_deleted(404) 일관된 가드 체인
   - PATCH: `NEW | CONTACTED | QUALIFIED | LOST` Zod enum 검증, CONVERTED 상태 리드 변경 시 409 반환, `{ status, updated_at, updated_by }` 반영
   - DELETE: 소프트 삭제 payload(`is_deleted: true, deleted_at, deleted_by, updated_at, updated_by`), 이미 삭제 시 404
   - POST `?action=convert`: 트랜잭션 외부에서 `generateDocNumber` 채번, `adminDb.runTransaction` 내부에서 리드 선조회(모든 읽기를 쓰기보다 먼저 실행), 이미 전환된 리드 재전환 시 쓰기 없이 `{ success: true, customerId, alreadyConverted: true }` 200 반환, `crmCustomerBaseSchema.safeParse` 검증 실패 시 400 및 쓰기 0회, 검증 통과 시 `crm_customers` 문서 set + 리드 `status: 'CONVERTED'` update 후 201 반환
3. **새 단위 테스트 ([id]/route.test.ts)**:
   - 읽기가 쓰기 뒤에 호출되면 throw하는 엄격 트랜잭션 목 구현
   - 12개 테스트(인증 403, 모듈 미구독 403, 권한 없음 403+쓰기 0회, PATCH 허용값 200, CONVERTED 직접 지정 400, 이미 전환 409, DELETE 200, 이미 삭제 404+쓰기 0회, 전환 201 set 1회/update 1회/source_lead_id 검증, 재전환 200 alreadyConverted+set 0회, 잘못된 이메일 400+쓰기 0회, 삭제된 리드 전환 404) 100% 통과
4. **CrmLeadsTab.tsx**:
   - `canWrite?: boolean`, `onRefresh?: () => void` 프롭스 추가
   - 상태 칸: canWrite 및 status !== 'CONVERTED' 시 `<select>` 렌더링, 변경 시 PATCH 및 toast/onRefresh
   - 작업 칸: canWrite 시에만 헤더/셀 렌더링, "고객 전환" 및 "삭제" 버튼에 `window.confirm` 및 로딩 중 disabled 처리, CONVERTED 리드는 "전환됨" 표시 및 삭제 가능 유지
   - 빈 목록 colSpan: `canWrite ? 8 : 7`
5. **SalesCrmFrame.tsx**:
   - 225행 한 줄만 `<CrmLeadsTab leads={leads} canWrite={canWrite} onRefresh={fetchCrmData} />`로 교체

## 4. 처리하지 못한 항목
- 없음 (계획서 요구사항 100% 충족)

## 5. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 없음 (owns 범위 외 파일 일체 수정하지 않음)
