# REPORT_PGR92-NEXTUP: Next.js 16.4.4 -> 16.4.6 보안 패치

## 1. 개요 및 실행 배경
Next.js 16.4.4에 알려진 보안 취약점이 있어 `next build` 시 `SecurityFatalError`로 중단되는 문제를 해결하기 위해, 16 계열 최신 패치판인 16.4.6으로 업그레이드했습니다.
공유 레인 환경이므로 node_modules 정션을 보존한 채 `package.json`, `package-lock.json`, `apps/admin/package.json`, `apps/admin/package-lock.json`만 안전하게 갱신했습니다.

## 2. 실행한 명령 및 종료 코드

1. 루트 패키지 및 잠금 파일 갱신:
   - 명령: `npm install --package-lock-only --no-audit --no-fund next@^16.4.6 @next/bundle-analyzer@^16.4.6`
   - 종료 코드: `0`
2. `apps/admin/package.json` 수정:
   - `next: "^16.3.1"` -> `next: "^16.4.6"` 수술적 1줄 변경
3. 루트 잠금 파일 작업공간 항목 동기화:
   - 명령: `npm install --package-lock-only --no-audit --no-fund`
   - 종료 코드: `0`
4. 관리자 앱 잠금 파일 갱신 (`A:\lanes\_tmp_pgr92_admin` 격리 실행):
   - 임시 폴더 생성 및 복사:
     - `New-Item -ItemType Directory -Force -Path "A:\lanes\_tmp_pgr92_admin"`
     - `Copy-Item apps\admin\package.json A:\lanes\_tmp_pgr92_admin\`
     - `Copy-Item apps\admin\package-lock.json A:\lanes\_tmp_pgr92_admin\`
   - 잠금 파일 업데이트:
     - 명령: `npm install --package-lock-only --legacy-peer-deps --no-audit --no-fund next@^16.4.6`
     - 종료 코드: `0`
   - 결과물 복사:
     - `Copy-Item A:\lanes\_tmp_pgr92_admin\package-lock.json apps\admin\package-lock.json -Force`

## 3. 루트 잠금 파일 버전 변경 내역

`git diff package-lock.json | Select-String -Pattern '^[-+].*"version"'`:
```diff
-            "version": "16.3.1",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
-            "version": "16.4.4",
+            "version": "16.4.6",
```
- 루트 `package-lock.json` 내 next 및 @next/* 11곳 외 다른 패키지 버전 변경 0건.

## 4. node_modules 정션(Junction) 보존 확인

- `(Get-Item node_modules).LinkType`: `Junction`
- `(Get-Item apps\admin\node_modules).LinkType`: `Junction`
- node_modules 정션이 깨지지 않고 정상 유지됨을 확인.

## 5. verify 검증 결과

PLAN.md 명시 verify 명령:
```bash
npm ls next@16.4.6 --package-lock-only && node -e "const l=require('./apps/admin/package-lock.json');process.exit(l.packages['node_modules/next'].version==='16.4.6'?0:1)" && node -e "const p=require('./package.json');process.exit(p.dependencies.next==='^16.4.6'&&p.devDependencies['@next/bundle-analyzer']==='^16.4.6'?0:1)" && node -e "const p=require('./apps/admin/package.json');process.exit(p.dependencies.next==='^16.4.6'?0:1)"
```
- 결과:
  - `npm ls next@16.4.6 --package-lock-only`:
    - `my-db@1.0.0 A:\lanes\pgr92-nextup`
    - `+-- @next/third-parties@16.3.1 (next@16.4.6 deduped)`
    - `+-- @sentry/nextjs@10.78.0 (next@16.4.6 deduped)`
    - `+-- cobil-admin@1.1.4 -> .\apps\admin (next@16.4.6 deduped)`
    - `` `-- next@16.4.6 ``
  - `apps/admin/package-lock.json` next version === `'16.4.6'` (통과)
  - `package.json` dependencies.next === `'^16.4.6'`, devDependencies['@next/bundle-analyzer'] === `'^16.4.6'` (통과)
  - `apps/admin/package.json` dependencies.next === `'^16.4.6'` (통과)
- 최종 검증 종료 코드: `0`

## 6. git diff --stat 요약

```text
 apps/admin/package-lock.json |  83 ++++++++++++++++++-----------------
 apps/admin/package.json      |   2 +-
 package-lock.json            | 102 ++++++++++++++++++++++++-------------------
 package.json                 |   4 +-
 4 files changed, 102 insertions(+), 89 deletions(-)
```
- owns 파일 범위(package.json, package-lock.json, apps/admin/package.json, apps/admin/package-lock.json, REPORT_PGR92-NEXTUP.md) 밖의 파일 변경 없음.
