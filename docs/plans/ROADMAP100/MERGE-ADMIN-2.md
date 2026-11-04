---
intent: MERGE-ADMIN-2 — 공통 코드 packages/core 로 통합 + 설정 경로 상수(데이터 이전 없음)
risk: high
owns:
  - "package.json"
  - "package-lock.json"
  - "packages/core/**"
  - "tsconfig.json"
  - "apps/admin/tsconfig.json"
  - "next.config.ts"
  - "apps/admin/next.config.ts"
  - "src/lib/**"
  - "apps/admin/src/lib/**"
  - "src/app/api/**"
  - "apps/admin/src/app/api/**"
  - ".eslintrc.json"
  - "eslint.config.mjs"
  - "scripts/harness.mjs"
  - "scripts/harness/**"
  - REPORT_MERGE-ADMIN-2.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "SEC-5: next.config turbopack.root 를 저장소 바깥으로 잡아 Vercel 전 함수 500 — 각 앱 root 는 앱 폴더 안"
  - "next build·tsc 는 기본 힙 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "운영 Firestore 데이터 변경 금지(1차) — 경로는 상수로만 묶는다"
open:
  - none
design:
  - docs/design/cobil-core/
---

# MERGE-ADMIN-2 — 공통 코드 packages/core 로 통합 + 설정 경로 상수(데이터 이전 없음)

## 할 일 (SPEC §1~§3·§5) — 선행 MERGE-ADMIN, CORE-D(분류 표)
1. workspaces + `packages/core` + 두 앱 별칭·`transpilePackages`(Next 16 문서 `node_modules/next/dist/docs/` 확인).
2. "반드시 같아야 함" 파일을 core 로 이동 — **한 파일씩 커밋**(이동 → 두 앱 import 교체 → 두 앱 tsc·시험). 차이는 고객앱 원본 + 관리자 전용 기능 병합, 시험으로 보존.
3. `billingPolicy` 이름 분리 + 같은 Firestore 문서 필드 충돌 표(REPORT).
4. `configPaths.ts` + 문자열 경로 사용처 교체 + 린트 래칫.
5. parity 게이트 3개 삭제(원본 1개 확인 후).

## 공통
포그라운드만, push·배포 금지, owns 밖 수정 금지. 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(사장님 확인 단계: Vercel 미리보기 두 앱 `/api/health` 200).

커밋 제목: `refactor(core): MERGE-ADMIN-2 두 앱 공통 코드를 packages/core 로 한 벌 통합·설정 경로 상수화(데이터 이전 없음)`
