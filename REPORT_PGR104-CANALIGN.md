# REPORT: PGR104-CANALIGN

## 1. 개요
서버 권한 판정(TS `can`)과 화면 권한 요약(`hasProfileGrant`)을 DB `app.can`과 동일한 규칙(manage는 grant·revoke 제외)으로 맞추고, `_record_template` 검사 제약 위반으로 항상 실패하던 DB 권한 회수 함수(`app.manage_permission` REVOKE)를 수정하였습니다.

## 2. 수정한 파일 및 라인 요약 (git diff)

### 신규 생성 파일
- `src/lib/authz/actionMatches.ts`: DB `app.can`과 일치하는 순수 판정 함수 `grantActionCovers` 구현 (14줄)
- `src/lib/authz/actionMatches.test.ts`: 25개 케이스 `it.each` 단위 테스트 구현 (34줄)
- `db/migrations/0068_manage_permission_revoke_fix.sql`: `app.manage_permission`의 REVOKE 분기 수정(취소자, 사유, 종료시각 업데이트 및 member_id 검증) 마이그레이션 (53줄)
- `tests/pg/pgr104_manage_permission_revoke.test.ts`: DB 권한 회수 R1~R5 시나리오 테스트 (142줄)

### 수정된 파일
- `src/server/authz/can.ts` (+6, -2):
  - Line 1: `import { grantActionCovers } from '@/lib/authz/actionMatches';` 추가
  - Line 86-87: DB `app.can` 규칙에 맞춰 `grantActionCovers(grant.action, action)` 호출로 통일
- `src/lib/v2/profilePermissions.ts` (+3, -1):
  - Line 3: `import { grantActionCovers } from '@/lib/authz/actionMatches';` 추가
  - Line 34: `hasProfileGrant` 본문에서 `grantActionCovers(grant.action, action)` 사용
- `src/lib/v2/profilePermissions.test.ts` (+31, 0):
  - manage 권한 시 조회/쓰기 활성화 테스트 추가
  - admin 권한 시 모든 행위 활성화 및 master 제외 테스트 추가
- `tests/pg/can.test.ts` (+32, 0):
  - manage 권한 테스트 (read·create·cancel 허용, approve·grant 거부) 추가
  - admin 권한 테스트 (동일 자원 전체 허용, 타 자원 거부) 추가
  - 타 회사 manage 권한 격리 테스트 추가

## 3. verify 실행 결과 (끝 10줄)

```
  - [예외 적용] sucrase (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] tailwindcss (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] tinyglobby (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] vite (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] vitest (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
[Audit Guard] 현재 취약점: critical=0, high=0, moderate=26, low=1 (기준선: critical=0, high=0)
[Audit Guard] PASS: 보안 취약점 래칫 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

Exit code: 0
