---
intent: CFG-UNIFY-2 — 설정 컬렉션 이름 SystemConfig 하나로 통일(이중 쓰기·읽기 → 복사 → 관찰 → 정리)
risk: high
owns:
  - "packages/core/src/configPaths.ts"
  - "packages/core/src/config/**"
  - "scripts/migrations/config-unify/**"
  - "firestore.rules"
  - REPORT_CFG-UNIFY-2.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness) && node scripts/migrations/config-unify/copy.mjs --dry-run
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

# CFG-UNIFY-2 — 설정 컬렉션 이름 SystemConfig 하나로 통일(이중 쓰기·읽기 → 복사 → 관찰 → 정리)

## 할 일 (SPEC §4) — 선행 MERGE-ADMIN-2. **운영 데이터를 건드리는 유일한 계약 — 단계마다 멈추고 사장님 확인**
1. 이중 쓰기·우선순위 읽기(core 한 곳에서만 — 경로 상수 덕분에 수정 지점 1곳).
2. 복사 스크립트 `copy.mjs`(`--dry-run` 기본, 실제 실행은 `--apply` + 사장님이 직접) — 옛→새 문서 복사, 이미 새 문서 있으면 비교 표만.
3. 규칙: 새 경로 규칙 **추가만**(옛 경로 규칙 유지) — 규칙 배포는 사장님.
4. 관찰 2주 뒤 옛 경로 읽기 제거·규칙 정리는 **CFG-UNIFY-3**(그때 클로드가 작성).

## 공통
포그라운드만, push·배포 금지, owns 밖 수정 금지. 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(사장님 확인 단계: Vercel 미리보기 두 앱 `/api/health` 200).

커밋 제목: `feat(core): CFG-UNIFY-2 설정 컬렉션 이름 통일 1단계(이중 쓰기·우선순위 읽기·복사 드라이런·새 규칙 추가)`
