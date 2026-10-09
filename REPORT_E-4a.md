# REPORT E-4a: EDI 거래처 설정 API

## 1. 구현 개요
E-4a 조각인 거래처 EDI 설정 API(F1 만들기, F2 수정·상태전환·보관, 조회 목록·상세) 구현을 완료했습니다.

## 2. 생성 및 수정 파일 (owns 대조)
모든 파일이 PLAN.md `owns` 목록 내에 있으며, 신규 생성 파일로만 구성되었습니다(기존 파일 수정 0건). 모든 파일은 200줄 이하 규칙을 엄격히 준수합니다.

- `src/app/api/scm/edi/partners/route.ts` (69줄)
- `src/app/api/scm/edi/partners/route.test.ts` (104줄)
- `src/app/api/scm/edi/partners/[id]/route.ts` (103줄)
- `src/app/api/scm/edi/partners/[id]/route.test.ts` (135줄)
- `src/services/scm/edi/partnerService.ts` (197줄)
- `src/services/scm/edi/partnerService.test.ts` (170줄)
- `src/services/scm/edi/partnerInput.ts` (156줄)
- `src/services/scm/edi/partnerInput.test.ts` (128줄)
- `src/services/scm/edi/ediPermissions.ts` (65줄)
- `src/services/scm/edi/ediPermissions.test.ts` (74줄)
- `src/app/api/scm/edi/partners/isolation.test.ts` (171줄)
- `REPORT_E-4a.md`

## 3. 권한 플래그 근거 (파일:행)
앱에서 사용자 권한 플래그가 저장 및 검사되는 위치:
- `canWriteSales`:
  - `src/utils/permissions/staffMutationGuard.d15.test.ts:5` (`custom_permissions: { canWriteSales: true, ... }`)
  - `src/utils/permissions/viewPermissions.test.ts:63` (`user: { custom_permissions: { canWriteSales: true } }`)
  - `src/app/api/scm/edi856/sftp/route.ts:34` (`checkWritePermission(uid, company_code, 'canWriteSales', adminDb)`)
- `canViewSales`:
  - `src/utils/permissions/viewPermissions.ts:29` (`canViewSales: { minLevel: 99, pairWriteKey: 'canWriteSales' }`)
  - `src/utils/permissions/viewPermissions.test.ts:26` (`user: { custom_permissions: { canViewSales: true } }`)
  - `src/utils/permissions/staffMutationGuard.d15.test.ts:5` (`custom_permissions: { canViewSales: true, ... }`)
- `canManageWarehouse`:
  - `src/app/api/scm/edi856/sftp/route.ts:33` (`checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb)`)
  - `src/utils/permissions/viewPermissions.test.ts:94` (`user: { custom_permissions: { canManageWarehouse: false } }`)

## 4. 검증(verify) 결과 및 끝 10줄
명령: `bash --% -c "node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/scm/edi/partners/route.ts \"src/app/api/scm/edi/partners/[id]/route.ts\" src/services/scm/edi/partnerService.ts src/services/scm/edi/partnerInput.ts src/services/scm/edi/ediPermissions.ts && npx vitest run src/app/api/scm/edi src/services/scm/edi src/lib/scm/edi && node scripts/harness/line-guard.mjs && node -e \"const {execSync:x}=require('child_process');const o=x('git grep -n -E \\\"typeof [A-Za-z_.]+ === .function.|[?]\\\.docs \\|\\||data[?]\\.\\(\\\\)\\\" -- src/services/scm/edi src/app/api/scm/edi ; exit 0',{shell:'bash'}).toString();if(o.trim()){console.error(o);process.exit(1)}console.log('OK')\""`
종료 코드: exit 0

실제 출력 끝 10줄:
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-4a

 Test Files  18 passed (18)
      Tests  126 passed (126)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 미처리 및 특이사항
- 미처리 항목: 없음 (F1~F2 설정·수정·상태전환·보관, 조회 및 §8-7, §8-8 격리/권한 시험 전원 통과).
- 범위 밖 미수정 항목: 없음 (`owns` 외 파일 수정 0건).
