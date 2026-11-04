# REPORT_H1ADM.md

## 1. 변경 요약

### 1) 회사 수정 API (`src/app/api/admin/companies/[code]/route.ts`)
- 관리자앱에서 지점 격리를 켜는 행위(`branch_isolation === true`) 차단: 400 `{ error: 'branch_isolation 은 관리자앱에서 켤 수 없습니다. 고객사 대표가 코빌원 설정에서 점검 후 켭니다.' }` 반환. update 0회, 감사 로그 0회.
- `branch_isolation === false`(긴급 끄기) 및 기타 허용 필드는 정상 동작 유지.

### 2) 회사 수정 테스트 (`src/app/api/admin/companies/[code]/branchIsolation.test.ts` & `branchIsolation.onlyoff.test.ts`)
- `branchIsolation.test.ts`: 기존 1개 케이스를 `branch_isolation 이 true(boolean) 일 때 400 반환 및 update 0회`로 수정.
- `branchIsolation.onlyoff.test.ts`: 신규 생성. true → 400·update 0·감사 0 / false → 200·update 1 / 다른 필드만(company_name) → 200 검증.

### 3) 사용자 수정 및 회사 이동 (`src/app/api/admin/users/[uid]/route.ts`)
- `userDoc` 사전 조회를 통해 회사가 실제로 변경될 때만(`newCompanyCode !== prevCompanyCode`) `Companies/{newCompanyCode}` 1회 조회.
- 대상 회사의 `branch_isolation === true` 이거나 읽기 실패 시 `updateData.is_approved = false`(승인 대기).
- `branch_isolation === false` 또는 필드/문서 없음은 `is_approved = true`.
- 회사가 변경되지 않는 요청(같은 회사 코드) 및 `company_code === null` 요청에는 `Companies` 읽기 0회 보장.

### 4) 사용자 회사 이동 테스트 (`src/app/api/admin/users/[uid]/companyMove.isolated.test.ts`)
- 신규 생성. 격리 켠 회사 이동(`is_approved: false` 및 지점 3필드 초기화), 꺼진 회사 이동(`is_approved: true`), 대상 회사 필드 없음(`is_approved: true`), 읽기 예외(`is_approved: false`), 같은 회사 값(Companies 읽기 0회), company_code null(읽기 0회) 전 케이스 검증.
- 기존 `companyMove.test.ts`, `route.test.ts`, `route.patch.test.ts` 무수정 전체 통과.

## 2. owns 파일 준수 및 라인 수 검증

| 파일 경로 | 작업 구분 | 라인 수 | 200줄 이하 여부 | BOM 유무 |
| :--- | :--- | :--- | :--- | :--- |
| `src/app/api/admin/companies/[code]/route.ts` | 수정 | 140줄 | PASS | NO BOM |
| `src/app/api/admin/companies/[code]/branchIsolation.test.ts` | 수정(1케이스) | 99줄 | PASS | NO BOM |
| `src/app/api/admin/companies/[code]/branchIsolation.onlyoff.test.ts` | 신규 생성 | 86줄 | PASS | NO BOM |
| `src/app/api/admin/users/[uid]/route.ts` | 수정 | 187줄 | PASS | NO BOM |
| `src/app/api/admin/users/[uid]/companyMove.isolated.test.ts` | 신규 생성 | 154줄 | PASS | NO BOM |
| `REPORT_H1ADM.md` | 신규 생성 | - | PASS | NO BOM |

## 3. verify 실행 결과 (exit code: 0)

실행 명령:
```bash
npx tsc --noEmit -p . && npx vitest run "src/app/api/admin/companies" "src/app/api/admin/users"
```

실제 실행 출력 끝 10줄:
```
 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-h1adm


 Test Files  9 passed (9)
      Tests  64 passed (64)
   Start at  22:50:33
   Duration  1.59s (transform 764ms, setup 0ms, import 5.15s, tests 232ms, environment 2ms)
```
