# REPORT_ADM-F1: 고객사 360 개요 탭 구현

## 1. 개요 및 계약 이행 내역
- **계약 ID**: `ADM-F1`
- **목적**: 고객사 상세 화면(`/companies/{code}` 및 고객사 테이블 확장 행)에 구독·결제·환불·사용량·티켓·오류·접속·연동·메모를 한눈에 파악하는 "고객사 360 개요" 탭 및 백엔드 API 구현
- **상태**: 완료 (Targeted Verification 전체 PASS)

---

## 2. 생성 및 수정 파일 목록 (`owns` 준수)

### 신규 생성 (17개 파일, 모두 `<= 199` 줄)
1. `apps/admin/src/components/companies/overview/overviewTypes.ts` (117줄) - 개요 및 카드별 TypeScript 인터페이스
2. `apps/admin/src/components/companies/overview/overviewUtils.ts` (51줄) - 개인정보 마스킹(이메일/전화번호/성명) 및 통화/날짜 포맷 헬퍼
3. `apps/admin/src/components/companies/overview/SubscriptionCard.tsx` (105줄) - 구독 상태, 플랜, 인원한도, 활성 모듈 요약 카드
4. `apps/admin/src/components/companies/overview/PaymentsCard.tsx` (107줄) - 최근 결제 내역 및 환불 요청(구독/토큰) 요약 카드
5. `apps/admin/src/components/companies/overview/UsageTokensCard.tsx` (101줄) - AI 토큰 잔액, 묶음(Lots), 최근 원장 트랜잭션 요약 카드
6. `apps/admin/src/components/companies/overview/SupportTicketsCard.tsx` (87줄) - 지원 문의 티켓 상태 및 최근 내역 요약 카드 (이메일 마스킹 적용)
7. `apps/admin/src/components/companies/overview/ErrorsCard.tsx` (78줄) - 최근 발생 시스템 오류(SystemLogs) 요약 카드
8. `apps/admin/src/components/companies/overview/AccessLogsCard.tsx` (77줄) - 최근 고객사 접근 기록(AccessLogs) 요약 카드 (성명 마스킹 적용)
9. `apps/admin/src/components/companies/overview/IntegrationsCard.tsx` (100줄) - 외부 API(ML 수요예측, DHL, 팝빌, 코드에프) 연동 상태 및 Key 설정 요약 카드
10. `apps/admin/src/components/companies/overview/AdminNotesCard.tsx` (117줄) - 운영 담당자 관리자 메모 목록 및 실시간 작성/삭제 카드
11. `apps/admin/src/components/companies/overview/CompanyOverviewTab.tsx` (104줄) - 2열 카드 그리드 마스터 탭 컴포넌트 (스켈레톤 및 부분 실패 대응)
12. `apps/admin/src/hooks/useCompanyOverview.ts` (120줄) - 개요 데이터 조회 및 메모 추가/삭제 React 훅
13. `apps/admin/src/app/api/admin/companies/[code]/overview/route.ts` (177줄) - 서버 병렬 읽기 및 부분 실패 허용 개요 조회 API (GET)
14. `apps/admin/src/app/api/admin/companies/[code]/overview/route.test.ts` (102줄) - 개요 API Vitest 유닛 테스트
15. `apps/admin/src/app/api/admin/companies/[code]/notes/route.ts` (144줄) - 메모 조회(GET), 등록(POST with Zod + auditLog + rateLimit), 삭제(DELETE with auditLog) API
16. `apps/admin/src/app/api/admin/companies/[code]/notes/route.test.ts` (116줄) - 메모 API Vitest 유닛 테스트
17. `apps/admin/src/app/companies/[code]/page.tsx` (55줄) - `/companies/{code}` 전용 고객사 360 대시보드 페이지

### 수정 (2개 파일, 모두 `<= 199` 줄)
18. `apps/admin/src/components/companies/CompanyInlineTabPanel.tsx` (101줄) - 첫 번째 인라인 탭으로 `360 개요`(`CompanyOverviewTab`) 탑재 및 기본 탭 설정
19. `apps/admin/src/components/companies/CompaniesTable.tsx` (188줄) - 기존 255줄에서 미사용 레거시 `PaymentHistory` 함수 제거하여 188줄로 경량화 및 분할

---

## 3. 검증 결과 (Verification Results)

### 1) Vitest 유닛 테스트 (`src/app/api/admin/companies`)
```
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/app/api/admin/companies/[code]/api-keys/route.test.ts (8 tests) 24ms
 ✓ src/app/api/admin/companies/[code]/overview/route.test.ts (3 tests) 17ms
 ✓ src/app/api/admin/companies/[code]/ai-policy/route.test.ts (6 tests) 22ms
 ✓ src/app/api/admin/companies/[code]/branchIsolation.test.ts (5 tests) 21ms
 ✓ src/app/api/admin/companies/[code]/branchIsolation.onlyoff.test.ts (3 tests) 16ms
 ✓ src/app/api/admin/companies/[code]/tokenActions.test.ts (11 tests) 26ms
 ✓ src/app/api/admin/companies/[code]/route.test.ts (12 tests) 27ms
 ✓ src/app/api/admin/companies/[code]/notes/route.test.ts (5 tests) 13ms

 Test Files  8 passed (8)
      Tests  53 passed (53)
   Start at  19:42:45
   Duration  1.25s
```

### 2) ESLint 검사 (Max Warnings 0)
```
Set-Location C:\tmp\mydb-cloud\apps\admin; npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/app/companies src/components/companies/overview "src/app/api/admin/companies/[code]/overview" "src/app/api/admin/companies/[code]/notes" src/hooks/useCompanyOverview.ts src/components/companies/CompanyInlineTabPanel.tsx src/components/companies/CompaniesTable.tsx
-> Exit Code: 0 (No warnings, DB 스키마 규격 company_code 준수)
```

### 3) 하네스 가드 검사
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 73 (기준선: 73)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] 기준선: A=0, B=0, C=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[line-guard] 현재 200줄 초과 파일 개수: 20 (기준선: 24)
[line-guard] 안내: 200줄 초과 파일 개수(20)가 기준선(24)보다 적습니다. 기준선을 20로 낮출 수 있습니다.
[Secret Guard] Running trivy secret scan...
[Secret Guard] 미허용 시크릿 발견 건수: 0 (허용 기준선: 0)
[Secret Guard] PASS: 예외 목록 외 미허용 시크릿이 발견되지 않았습니다. (검사 통과)
```

### 4) BOM 및 특수문자 검사
- UTF-8 Without BOM 검증: PASS
- `₩` 기호 배제 (`원` 또는 `formatWon` 사용): PASS

---

## 4. 못 한 것 및 Open 항목 (SPEC §1)
- **`Incidents` (장애·보상) 카드 제외 및 Open 보고**:
  - SPEC §1: *"위 필드 중 회사 단위 where 가 안 되는 컬렉션(company_code 필드 없음)은 구현 첫 단계에서 확인해 해당 카드 제외 + open"*
  - 분석 결과: `Incidents` 컬렉션은 플랫폼 전체 장애를 기록하는 전역 컬렉션으로 `company_code` 필드가 존재하지 않습니다. 개별 회사 보상 이력은 `Incidents/{incidentId}/Compensations/{cc}` 하위 컬렉션에 분산 저장되어 있으나, `collectionGroup('Compensations')` 복합 인덱스가 정의되어 있지 않아 단일 쿼리로 회사별 조회가 불가능합니다.
  - 조치: SPEC 지침에 따라 "장애·보상" 카드는 360 개요 탭 카드 그리드에서 제외하고 본 보고서에 open으로 남깁니다.

---

## 5. 규칙 변경 목록 (Firestore Rules & Indexes 제안)
단일 원본 보호 규칙에 따라 `firestore.rules`와 `firestore.indexes.json`을 직접 수정하지 않고 아래 변경 사항을 제안합니다:

1. **`Companies/{cc}/AdminNotes` 보안 규칙 추가 제안**:
   ```javascript
   match /Companies/{companyCode}/AdminNotes/{noteId} {
     allow read, write: if isAdmin();
   }
   ```
2. **`Compensations` 컬렉션 그룹 인덱스 추가 제안** (추후 장애·보상 카드 복원 시):
   ```json
   {
     "collectionGroup": "Compensations",
     "queryScope": "COLLECTION_GROUP",
     "fields": [
       { "fieldPath": "company_code", "order": "ASCENDING" },
       { "fieldPath": "created_at", "order": "DESCENDING" }
     ]
   }
   ```
