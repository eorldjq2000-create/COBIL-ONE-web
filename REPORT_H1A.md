# REPORT_H1A

## 1. 수정 및 생성 파일 목록 (owns 대조)
- [x] `src/app/api/companies/branch-isolation/route.ts` (신규, 134줄)
- [x] `src/app/api/companies/branch-isolation/checklist.ts` (신규, 184줄)
- [x] `src/app/api/companies/branch-isolation/route.test.ts` (신규, 164줄)
- [x] `src/app/api/companies/branch-isolation/checklist.test.ts` (신규, 148줄)
- [x] `src/app/api/hr/staff/approvalBranch.ts` (신규, 58줄)
- [x] `src/app/api/hr/staff/approvalBranch.test.ts` (신규, 99줄)
- [x] `src/app/api/hr/staff/route.ts` (기존 수정, 197줄)
- [x] `REPORT_H1A.md` (신규)

모든 파일이 200줄 이하 제한을 충족하며, owns 외 파일 수정은 없습니다.

## 2. 작업 내용 요약
1. **checklist.ts**:
   - `summarizeResidual`: 격리 컬렉션 26종의 잔여 건수 집계 (0건 제외, 음수 0 처리)
   - `classifyCompanyWide`: 승인 직원 중 전사 조회 사유(HQ, ROLE, RANK, ALL_BRANCHES, EXTRA_BRANCHES) 분류, master 및 미승인 직원 제외, 정렬 보장
   - `hqListVersion`: 전사 조회자 목록 sha256 16자 해시 버전 생성 (정렬 불변성 보장)
   - `countOrphans`: 본사 별칭 제외 및 branch_uid 미부여 직원, activeBranchNames 미등록 HR.branches 수 집계
   - `collectChecklist`: Firestore 읽기 및 전체 점검표 생성
2. **route.ts (`/api/companies/branch-isolation`)**:
   - GET: master 권한 검증 및 점검표 조회
   - POST: zod strict 스키마(`enabled: boolean`, `confirmHqListVersion?: string`), 동일 값 no-op(200), false 끄기(update + WORM), true 켜기(점검표 재계산, ready 검증 409, 버전 검증 409, update + WORM)
3. **approvalBranch.ts & route.ts (`/api/hr/staff`)**:
   - `applyApprovalBranch`: 미승인 업데이트/기승인 시 읽기 0회, 스위치 off 시 무시, 스위치 on 시 `approveBranchUid` 검증/반영 및 미지정 시 400 `BRANCH_REQUIRED` 차단
   - `/api/hr/staff/route.ts`: safeUpdates 루프 직후 2줄로 `applyApprovalBranch` 연동

## 3. verify 실행 결과 (exit 0)
```
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 93 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 93로 낮출 수 있습니다. (현재: 93 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-h1a


 Test Files  17 passed (17)
      Tests  104 passed (104)
   Start at  22:53:03
   Duration  5.74s (transform 2.76s, setup 0ms, import 35.15s, tests 446ms, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미해결 항목
- 없음 (open: none)

## 5. 범위 밖 발견 사항
- 없음
