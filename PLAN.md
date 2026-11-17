---
intent: "PGR92-NEXTUP: 설치된 Next.js 16.4.4 에 알려진 보안 취약점이 있어 next build 가 SecurityFatalError 로 멈춘다. 같은 16 계열 패치판 16.4.6 으로 올린다(사장님 11-18 '올려줘'). package.json·잠금 파일만 바꾸고 node_modules 는 건드리지 않는다(레인은 공유 정션이라 설치는 병합 뒤 클로드가 한다)"
risk: medium
base: 1c658186
owns:
  - package.json
  - package-lock.json
  - apps/admin/package.json
  - apps/admin/package-lock.json
  - REPORT_PGR92-NEXTUP.md
owns_source: "클로드 조사(1c658186). package.json:75 next ^16.3.1, :93 @next/bundle-analyzer ^16.3.1, apps/admin/package.json:28 next ^16.3.1. 루트 package-lock.json 의 node_modules/next 는 16.4.4(:18819-18820), apps/admin/package-lock.json 의 node_modules/next 는 16.4.5(:8081-8082). .npmrc 에 legacy-peer-deps=true. 클로드가 같은 명령을 임시 복사본에서 미리 돌려 봤다: 루트 잠금 파일 변경은 next·@next/* 11곳 16.4.4/16.3.1 → 16.4.6 뿐이고 다른 패키지 버전 변경 0건, 관리자 잠금 파일은 next 16.4.5 → 16.4.6."
tests_checked:
  - "의존성 버전만 바뀌고 소스 파일은 바뀌지 않는다. 화면·서버 시험은 병합 뒤 클로드가 새 node_modules 로 빌드·전체 하네스를 돌려 확인한다(이 레인의 node_modules 는 옛 16.4.4 정션이라 레인 안에서는 빌드 확인 불가)"
verify: npm ls next@16.4.6 --package-lock-only && node -e "const l=require('./apps/admin/package-lock.json');process.exit(l.packages['node_modules/next'].version==='16.4.6'?0:1)" && node -e "const p=require('./package.json');process.exit(p.dependencies.next==='^16.4.6'&&p.devDependencies['@next/bundle-analyzer']==='^16.4.6'?0:1)" && node -e "const p=require('./apps/admin/package.json');process.exit(p.dependencies.next==='^16.4.6'?0:1)"
attempt: 1
open:
  - none
---

# PGR92-NEXTUP — Next.js 16.4.4 → 16.4.6 보안 패치

## 확정 사실

- 1c658186 에서 `next build --webpack` 이 페이지 생성까지 끝난 뒤 `SecurityFatalError: Your version of Next.js is affected by a known security vulnerability` 로 멈춘다(로그 A:/lanes/_rv/pgr35_1c658186_buildw2.log:1095-1096). npm 최신 16 계열은 16.4.6.
- package.json:75 `"next": "^16.3.1"`, :93 `"@next/bundle-analyzer": "^16.3.1"`(devDependencies), apps/admin/package.json:28 `"next": "^16.3.1"`.
- 저장소 .npmrc 에 `legacy-peer-deps=true` 가 있어 아래 명령이 firebase 11/12 충돌 없이 돈다.
- 이 레인의 node_modules·apps/admin/node_modules 는 A:/lanes/pgr6-ui0 로 가는 정션이다. `npm install`(잠금 전용 아님)·`npm ci` 를 돌리면 정션이 실폴더로 바뀌어 다른 레인이 깨진다.

## 할 일

### §1 루트 (레인 루트에서)

```
npm install --package-lock-only --no-audit --no-fund next@^16.4.6 @next/bundle-analyzer@^16.4.6
```
- 이 명령이 package.json:75·:93 과 package-lock.json 을 함께 바꾼다. 손으로 고치지 마라.
- 그다음 apps/admin/package.json:28 의 `"next": "^16.3.1"` 한 줄만 `"next": "^16.4.6"` 으로 바꾸고, 루트에서 `npm install --package-lock-only --no-audit --no-fund` 를 한 번 더 돌려 루트 잠금 파일의 작업공간 항목(`apps/admin`)을 맞춘다.

### §2 관리자 앱 자체 잠금 파일

apps/admin 은 작업공간이라 그 폴더에서 npm 을 부르면 루트에 적용된다. 그래서 임시 폴더에서 돌리고 결과만 되돌려 놓는다:
```
mkdir A:\lanes\_tmp_pgr92_admin
copy apps\admin\package.json A:\lanes\_tmp_pgr92_admin\
copy apps\admin\package-lock.json A:\lanes\_tmp_pgr92_admin\
cd A:\lanes\_tmp_pgr92_admin
npm install --package-lock-only --legacy-peer-deps --no-audit --no-fund next@^16.4.6
copy /Y package-lock.json <레인>\apps\admin\package-lock.json
```
- apps/admin/package.json 은 §1 에서 이미 `^16.4.6` 이다. 임시 폴더의 package.json 은 되돌려 놓지 않는다(같은 값).
- 임시 폴더 A:\lanes\_tmp_pgr92_admin 은 그대로 둔다(지우지 마라, 클로드가 정리한다).

### §3 확인·보고서·커밋

- `git diff --stat` 에 바뀐 파일이 정확히 package.json·package-lock.json·apps/admin/package.json·apps/admin/package-lock.json 넷인지 본다.
- 루트 잠금 파일에서 버전이 바뀐 줄을 `git diff package-lock.json | findstr /R "^[-+].*\"version\""` 로 뽑아 보고서에 그대로 붙인다(기대: next·@next/* 만 16.4.6).
- `REPORT_PGR92-NEXTUP.md`: 돌린 명령과 종료 코드, 위 버전 변경 목록, verify 결과, `(Get-Item node_modules).LinkType` 이 여전히 `Junction` 인지. 커밋 1개: `fix(deps): PGR92 Next.js 16.4.6 보안 패치`.

## 허용

- §1·§2 의 npm 명령(전부 `--package-lock-only`)과 apps/admin/package.json:28 한 줄 수정.

## 금지

- `npm install`·`npm ci`·`npm update` 를 `--package-lock-only` 없이 돌리지 마라(node_modules 정션이 깨진다).
- next·@next/* 말고 다른 패키지 버전을 바꾸지 마라. `npm audit fix` 금지.
- package-lock.json 을 손으로 고치지 마라.
- eslint-config-next(package.json:109)는 이번에 바꾸지 마라.
- 소스 파일(src/**, apps/admin/src/**)을 고치지 마라.
- 하네스·시험·빌드를 돌리지 마라(레인 node_modules 는 옛 버전이라 의미가 없다 — 클로드가 병합 뒤 돌린다).
