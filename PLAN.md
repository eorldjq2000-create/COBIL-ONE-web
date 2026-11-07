---
intent: PGR9-INT4 — 검수 합격한 자원 보강 R1·R2·R3 레인을 통합 브랜치 최신(35630d0c, R4 포함)과 한 레인에서 합친다. 다섯 레인이 같은 기존 레지스트리 시험의 자원 수·목록을 각자 고쳐 충돌하므로, 모두 반영한 값으로 한 번만 해결하고 전체 pgr3 시험을 통과시킨다.
risk: low
bundle: 병합 3건 + 공용 레지스트리 시험 충돌 해결을 한 계약으로 묶음
owns:
  - tests/pg/pgr3_z_registry.test.ts (자원 수·미등록 목록 단언만)
  - tests/pg/pgr3_2_registry.test.ts (sample_request 관련 단언만)
  - tests/pg/pgr3_7_registry.test.ts (충돌 구간만)
  - docs/design/pg-rebuild/01_domain_map.md (새 자원 행만, 양쪽 모두 남김)
  - PLAN.md (충돌 시 이 계약 쪽을 남긴다)
  - REPORT_PGR8-R1.md (3절 통과 문구 정정만)
  - REPORT_PGR9-INT4.md
owns_source: 클로드 확인(11-08 06:50) — 이 레인(rebuild/pgr8-r3-g)은 R3 합격본(feddd3e6). 합칠 브랜치는 통합 35630d0c(R4 추가 privacy_request·support_access), rebuild/pgr8-r1-g 29d15bd5(R1 합격, sample_request 신설), rebuild/pgr8-r2-g 4a16bfa9(R2 합격, download_log 신설·pgr3_7_registry 수정). 기준 등록 수 232 에서 R3 +1(system_notice, 지도에 행 추가함), R4 +2, R1 +1, R2 +1. R1 검수에서 pgr3_2_registry 의 지도 테이블 목록·전이 간선에 sample_request(DRAFT, REQUESTED, SHIPPED, CLOSED 전이 3개)가 없어 실패, R1 REPORT 3절은 pgr3_2·pgr3_z 통과라고 잘못 적음.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_ tests/pg/pgr8_ && node scripts/harness/line-guard.mjs && npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0
attempt: 1
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. push 금지. BOM 없이. 한글은 편집 도구로. 운영 코드(src/**)·마이그레이션은 고치지 마라 — 충돌은 시험·문서에만 있어야 한다(코드 충돌이 나면 멈추고 REPORT 에 적어라).

## 할 일
1. 이 레인 폴더에서 차례로 병합(--no-ff): 35630d0c → rebuild/pgr8-r1-g → rebuild/pgr8-r2-g. 각 병합마다 충돌을 해결하고 병합 커밋(--no-verify 금지).
2. PLAN.md 충돌은 이 계약(HEAD 쪽)을 남긴다. 도메인 지도 충돌은 양쪽 행 모두 남긴다.
3. pgr3_z_registry: 등록 자원 수와 미등록 목록을 모든 레인 반영 값으로. 숫자는 추측하지 말고 시험을 돌려 실제 등록 수와 맞추고, 232 + 5 = 237 인지 확인(다르면 이유를 REPORT 에). 도메인 지도에 행이 없는 새 자원은 미등록 목록에 남는다 — 지도에 행을 넣어 해결할지는 R3 의 system_notice 처리와 같은 방식으로 통일하고 REPORT 에 적어라.
4. pgr3_2_registry: sample_request 를 지도 테이블 목록·전이 간선에 반영(지도 문서에 행·전이 줄을 넣는 방식이 시험 구조와 맞으면 그쪽으로). 다른 단언은 그대로.
5. REPORT_PGR8-R1.md 3절의 "pgr3_2·pgr3_z 통과" 문구를 실제(통합 단계에서 해결)로 정정.
6. 마지막에 verify 전체 exit 0 (기준 커밋부터 있던 pgr3_4 목록 열 수·pgr3_6 open_item_id 실패는 통합 최신에서 이미 고쳐졌으므로 이제 실패하면 안 된다).

## REPORT_PGR9-INT4.md
병합별 충돌 파일·해결 전/후, 최종 등록 수, verify 각 명령 exit code·통과 수 원문.
