# W4 N-S 실행 보고

## 첫 실행 원문

명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_n_execution.test.ts`
exit code: **1**

```text
 RUN  v4.1.12 A:/lanes/pgr18-ns
No test files found, exiting with code 1
filter: tests/pg/w4_n_execution.test.ts
include: tests/pg/**/*.test.ts
exclude:  apps/**, node_modules/**, .next/**, src/**
```

시험 파일 부재이며 기능 RED 증거가 아니다. 아래 실제 HTTP+PG 재실행과 구분한다.

## 시작 상태

- `git status --short`, `git diff --name-only`: 출력 없음(깨끗한 작업 트리).
- 브랜치: `rebuild/pgr18-ns`. 커밋·push·배포·하위 에이전트 없음.
- 시작 `npm.cmd audit --omit=dev --json`: exit **1**, info 0 / low 0 / moderate **20** / high **0** / critical **0**.
- 계약 기준 moderate 13을 이미 초과한다. 의존성·래칫은 owns 밖이므로 수정하지 않는다.
- 시작 Firebase: **895**개, 기준선 **902**개, 측정 명령 exit 0. 이 owns의 기존 Firebase 참조 제거 대상은 0개.
- 실제 PG 127.0.0.1:5432 접속 포트 열림. 시험은 무작위 이름의 격리 DB만 사용한다.

## 미합류 경계

- H: `src/server/hr/w4/shiftCapacity.ts` 없음(본 레인 및 pgr18-hs에서 확인).
- I/P/F: 본 레인에 생산 수불·구매 변환·원가 전표의 caller-client 원자 서비스 없음.
- C: 생산 LOT/시리얼 입력·BOM 스냅샷·근무조 매핑·추천 변환 유일성 SQL 미합류. 마이그레이션·공통 모듈은 수정하지 않는다.
- 이 경계는 성공/0 가용량/0 원가로 대체하지 않는다. 연결 시험 전체 통과로 보고하지 않는다.

## 이어받기 시작 및 기능 RED

- 레인 `A:/lanes/pgr18-nsb`, HEAD `7a5a66fd`. 시작 status/diff 출력 없음. WIP의 18개 파일을 보존하고 남은 작업을 이어받는다.
- 첫 재실행: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_n_execution.test.ts`, exit **0**.
```text
 Test Files  1 passed (1)
      Tests  3 passed (3)
```
- 위 시험은 범용 쓰기 우회 방어이며 생산 완료 종단 성공은 아니다.
- 이어받기 시작 audit: `npm.cmd audit --omit=dev --json`, exit **1**, info 0 / low 0 / moderate **20** / high **0** / critical **0**. Firebase **895** / 기준선 **902**, exit 0.
- 기능 RED: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_n_planning.test.ts`, exit **1**.
```text
 Test Files  1 failed (1)
      Tests  4 failed (4)
```
- 예측/MPS/ECO/외주 헤더의 범용 POST가 모두 실제 **201**로 저장되어 기대 **405**와 불일치했다. 컴파일·접속 실패가 아닌 기능 RED다.

작업 진행 중. 최종 검증과 C 제출안은 실제 실행 후 기록한다.
