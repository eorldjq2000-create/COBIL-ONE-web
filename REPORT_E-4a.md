# REPORT E-4a: EDI 거래처 설정 API (Attempt 2)

## 1. 구현 개요
E-4a-2 조각을 완료했습니다.
- `ediPermissions.ts`: 사용자 문서 직접 플래그(`custom_permissions`, `user[key]`) 조회를 전면 제거하고, 앱 서버 권한(`checkWritePermission`, `checkViewPermission` — 부서·직급 권한 합산 체계)을 비동기 조회하도록 전환했습니다.
- S: master·admin 동기 판정 유지 (viewer는 false, master는 서버 권한 호출 0).
- W·X·V: `(actor, db)` 비동기 함수로 전환.
  - W: `canWriteSales` 서버 쓰기 권한 판정.
  - X: `canManageWarehouse` || `canWriteSales` 서버 쓰기 권한 판정.
  - V: `canManageWarehouse` || `canWriteSales` || `canViewSales` 서버 뷰 권한 판정.
  - 권한 판정 중 예외 발생 시 fail-closed(false 반환).
  - viewer는 서버 판정이 true여도 즉시 false.
- `partnerService.ts`: `getPartner` 내 V 권한 판정을 `await canEdiView(actor, db)`로 전환.
- `partners/route.ts`: GET 핸들러의 V 권한 판정을 `await canEdiView(auth, db)`로 전환.
- `ediPermissions.server.test.ts`: 부서 권한 부여, 최상위 플래그 위조 방어, viewer 차단, 예외 방어, master 서버 호출 0건 등 5대 시나리오 검증 추가.
- `isolation.test.ts` & `ediPermissions.test.ts`: 비동기 시그니처 및 서버 권한 목 기반으로 전수 통과.

## 2. 생성 및 수정 파일 (owns 대조)
모든 변경 파일은 PLAN.md `owns` 목록 내에만 존재하며, 기존 시스템 파일의 임의 수정은 0건입니다.
모든 파일은 200줄 이하 원칙을 엄격하게 준수합니다.

- `src/services/scm/edi/ediPermissions.ts` (108줄) - 서버 권한 함수 기반 비동기화 및 직접 플래그 조회 제거
- `src/services/scm/edi/ediPermissions.test.ts` (115줄) - 기존 단언 보존 및 비동기 시그니처 정렬
- `src/services/scm/edi/ediPermissions.server.test.ts` (122줄, 신규) - 서버 권한 통합 테스트 5종
- `src/services/scm/edi/partnerService.ts` (197줄) - getPartner 내 await canEdiView 전환
- `src/app/api/scm/edi/partners/route.ts` (73줄) - GET 내 await canEdiView 전환
- `src/app/api/scm/edi/partners/isolation.test.ts` (185줄) - 서버 권한 목 연동 통과
- `REPORT_E-4a.md`

## 3. 권한 플래그 및 키 타입 근거 (파일:행)
1) `canViewSales`의 `checkViewPermission` 키 타입 포함 여부:
- `src/utils/permissions/viewPermissions.ts:7` (`export type ViewKey = ... | 'canViewSales' | ...`)
- `src/utils/permissions/viewPermissions.ts:29` (`canViewSales: { minLevel: 99, pairWriteKey: 'canWriteSales' }`)
- `src/utils/permissions/serverPermissions.ts:159` (`key: ViewKey`) -> `checkViewPermission(uid, cc, 'canViewSales', db, userData)` 타입 완벽 일치.

2) 권한 판정 함수 선례 및 참조처:
- `src/utils/permissions/serverPermissions.ts:146` (`checkWritePermission`)
- `src/utils/permissions/serverPermissions.ts:156` (`checkViewPermission`)
- `src/app/api/scm/edi856/sftp/route.ts:33-35` (기존 EDI 라우트 선례)
- `src/utils/permissions/clientPermissions.ts:14` (`canWriteSales`, `canManageWarehouse` 정의)
- `src/utils/permissions/types.ts:7` (`WRITE_PERMISSION_KEYS` 내 `canWriteSales`)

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

 Test Files  19 passed (19)
      Tests  131 passed (131)
   Start at  04:56:12
   Duration  1.41s (transform 2.14s, setup 0ms, import 6.78s, tests 237ms, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 미처리 및 특이사항
- 미처리 항목: 없음 (5대 서버 권한 시나리오 및 라우트 권한 행렬/격리 전원 통과).
- 범위 밖 미수정 항목: 없음 (`owns` 외 파일 수정 0건, BOM 없음).
