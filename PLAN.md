---
intent: PGR4-H — 트랜잭션 전 훅과 파일 저장소. PGR2B 는 defineRoute 가 핸들러 전에 트랜잭션을 열어서(외부 저장을 트랜잭션 밖에서 할 길이 없어) 가져오기 원본 파일을 보관하지 못했다(file_object 상태 PENDING_UPLOAD, bucket 'pending-r2'). ADR D6(파일은 R2, DB 엔 메타데이터). ① defineRoute 에 트랜잭션 시작 전 실행 훅, ② ObjectStore 인터페이스(로컬 디스크 구현 + R2 구현 자리 — R2 는 S3 호환 API 를 fetch 로, 실제 키 없음), ③ 가져오기 업로드가 원본을 저장하고 file_object 를 AVAILABLE 로. 화면·서명 URL 다운로드는 하지 않는다.
risk: high
owns:
  - src/server/http/defineRoute.ts
  - src/server/http/types.ts
  - src/server/storage/**
  - src/app/api/v2/imports/route.ts
  - src/server/import/**
  - tests/pg/pgr4_h_*.test.ts
  - REPORT_PGR4-H.md
owns_source: 클로드 확인(11-07, rebuild/pgr2-int 9ce1422c) — src/server/http/defineRoute.ts:84 executeInDb = readOnly ? withReadRequest : withRequest, :87 executeInDb(...) 안에서 :150 definition.handler(routeCtx). src/app/api/v2/imports/route.ts 가 file_object 를 bucket 'pending-r2'·status PENDING_UPLOAD 로 넣는다. app.file_object(bucket, object_key, original_name, mime_type, size_bytes, sha256 bytea, status PENDING_UPLOAD/AVAILABLE/..., data_class(0005 추가)).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && node scripts/harness/line-guard.mjs && npx eslint src/server src/app/api/v2 tests/pg --max-warnings=0 && node scripts/harness/error-leak-guard.mjs && node scripts/harness/route-params-guard.mjs && test -z "$(git diff --name-only --diff-filter=MD 9ce1422c -- tests/pg)" && git diff --quiet 9ce1422c -- db src/server/auth src/server/db src/server/resources
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. BOM 금지. push 금지. **커밋하지 마라**(클로드가 검수 후 커밋). 파일당 200줄 이하. 기존 시험 수정 금지. `npm install` 금지(새 패키지 금지 — R2 는 fetch + AWS SigV4 를 node:crypto 로 직접). 실제 키 금지. **defineRoute 의 기존 동작(인증·멱등·대리접속·오류 처리)을 바꾸지 마라** — 훅이 없는 라우트는 지금과 똑같이 동작해야 한다(기존 시험 전부 통과).

**DB:** 로컬 Postgres `127.0.0.1:5432`, postgres trust(WSL). `tuple concurrently updated` 실패는 그 파일만 한 번 재실행.

## 할 일 (실패하는 시험 먼저 → 고침 → 통과)

1. **훅:** RouteDefinition 에 `beforeTx?: (ctx: { req; authUser; companyId; branchId; memberId; input; params; idempotencyKey }) => Promise<unknown>` 추가. 인증·입력 검증·**권한 검사** 뒤, 트랜잭션 시작 전에 실행하고 결과를 handler 의 `ctx.pre` 로 넘긴다. 권한 검사가 지금 트랜잭션 안에서만 된다면, 훅이 있는 라우트에 한해 훅 전에 읽기 트랜잭션으로 같은 can 판정을 한 번 더 한다(권한 없는 요청이 저장소에 쓰지 못하게). 같은 멱등 키 재요청이 저장된 응답을 돌려주는 경우 훅을 실행하지 않는다.
2. **저장소** `src/server/storage/objectStore.ts`: `interface ObjectStore { put(key, body: Uint8Array, mime): Promise<void>; get(key): Promise<Uint8Array>; delete(key): Promise<void> }`. `LocalDiskObjectStore(rootDir)` — 키에 `..`·절대경로·역슬래시·NUL 이면 오류. `R2ObjectStore({ accountId, bucket, accessKeyId, secretAccessKey })` — `https://<accountId>.r2.cloudflarestorage.com/<bucket>/<key>` 에 SigV4(region auto, service s3) 서명 PUT/GET/DELETE(fetch, 10초 타임아웃). `getObjectStore()` 는 `OBJECT_STORE=local` 이면 `OBJECT_STORE_DIR` 필수, `OBJECT_STORE=r2` 면 R2 네 값 필수, 그 외·누락은 오류(기본값으로 떨어지지 마라). bucket 이름은 store 가 알려 준다(`local` 또는 R2 bucket).
3. **가져오기 원본 보관:** imports POST 에 beforeTx 를 붙여 원본을 `imports/<company_id>/<sha256hex>` 로 put(같은 회사·같은 해시면 같은 키 — 중복 업로드 안전), 핸들러는 file_object 를 status AVAILABLE·bucket = store 의 bucket 으로 넣는다. DB 실패 시 남은 객체는 지우지 않는다(같은 키 재사용이라 고아가 쌓이지 않음 — REPORT 에 적는다).
4. **시험**: 훅 없는 기존 라우트 전부 그대로(기존 시험이 증명); 훅 있는 라우트에서 권한 없는 멤버 → 403 이고 저장소 쓰기 0(로컬 디렉터리 파일 수); 같은 멱등 키 재요청 → 훅 미실행(호출 횟수 카운터); 로컬 저장소 키 거부 4종; OBJECT_STORE 미설정·local 인데 DIR 없음 → 오류; R2 서명 — AWS 공식 문서의 SigV4 예제 값(문서 URL 을 시험 주석에)으로 서명 문자열 일치를 단언하고, 127.0.0.1 가짜 서버로 PUT/GET 왕복; 가져오기 업로드 → file_object AVAILABLE + 디스크에 원본 바이트 동일.
5. **REPORT_PGR4-H.md**: 바뀐 함수, 1번 권한 판정 방식, verify 끝 20줄, 커밋 제안 메시지 1줄.

## 금지 / 단, 해도 되는 것
금지: owns 밖 수정, 새 패키지, 실제 키·실제 R2 호출, 훅이 권한 검사 전에 실행, 기존 defineRoute 동작 변경, 커밋.
단, 해도 되는 것: defineRoute 를 작은 함수로 나누기(200줄 맞추기), 가져오기 모듈 안 리팩터.
