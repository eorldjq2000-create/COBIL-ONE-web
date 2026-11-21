# Postgres 백업·복구 운영

원장은 Postgres다. 실행 환경은 Node.js 24와 원본 서버 버전 이상인 `pg_dump`·`pg_restore`다.
새 npm 의존성 없이 Node의 TypeScript 실행 기능을 사용한다.

## 저장 및 검증 경로

1. 원본에서 읽기 전용 REPEATABLE READ 트랜잭션을 연다.
2. 백업 범위(아래 "백업 범위와 실행 위치") 테이블의 정확한 행 수를 읽고 `pg_export_snapshot()`을 내보낸다.
3. 같은 스냅샷을 `pg_dump -Fc --schema=app --schema=public --extension=pgcrypto --snapshot=…`에 전달한다.
4. stdout → AES-256-GCM → SHA-256/크기 집계 → R2 multipart 업로드로 연결한다.
5. 성공 객체 옆에 `<objectKey>.manifest.json`을 저장한다. 원본 DB 식별자·전체 테이블 행 수·
   크기·체크섬·실행 ID·시각을 포함한다. 초 단위 KST 시각 뒤의 실행 UUID로 동시 실행을 구별한다.

덤프 전체를 Buffer로 만들지 않는다. multipart는 8 MiB씩 한 번에 한 파트만 보낸다.
파트 10,000개를 넘으면 실패한다(암호화된 압축 덤프 약 78 GiB까지).
백업 포맷 v2는 `CBKP + 버전 + IV(12B) + 암호문 + GCM 태그(16B)`다.
복호화는 기존 v1도 지원하지만, 안전 리허설에는 식별자와 전체 행 수를 갖춘 새 매니페스트가 필요하다.
기존 매니페스트에 검증 정보를 추측해 채우지 말고 새 백업을 만든다.

## 백업 범위와 실행 위치

- 덤프와 행 수 비교 범위는 `src/server/backup/databaseSafety.ts` 의 `BACKUP_SCHEMAS`(`app`·`public`)와 `BACKUP_EXTENSIONS`(`pgcrypto`) 한 곳에서 정한다. `app.uuidv7()` 가 `public.gen_random_bytes` 를 부르므로 pgcrypto 를 빼면 안 된다.
- Supabase 가 관리하는 스키마(`auth`·`storage`·`realtime`·`vault`·`graphql`·`graphql_public`·`extensions`)는 넣지 않는다. 전체 덤프는 `supabase_vault` 확장과 `extensions` 스키마의 이벤트 트리거 때문에 일반 Postgres 에 복원되지 않는다(2026-11-21 운영 덤프로 확인). 그날 `auth.users`·`storage.objects`·`vault.secrets` 는 0행이었다. Supabase Auth 를 쓰기 시작하면 `BACKUP_SCHEMAS` 에 더하고 복구 연습을 다시 한다. Storage 파일 본문은 DB 밖이라 이 백업에 없다.
- 복구 연습 샌드박스는 만든 직후 비어 있는 `public` 스키마를 지운다. 덤프가 `CREATE SCHEMA public` 을 담고 있기 때문이다.
- 실행 위치는 GitHub Actions `.github/workflows/scheduled-jobs.yml` 의 `postgres-backup` 작업(매시 정각, `postgres:18` 컨테이너)이다. Cloudflare Workers 는 `pg_dump` 를 실행할 수 없고, 노트북 스케줄러는 노트북이 꺼지면 멈춘다.
- 운영 접속 계정은 `cobil_backup`(마이그레이션 0077: `pg_read_all_data`+RLS 우회, 쓰기 권한 없음)이다. GitHub 비밀 `BACKUP_DATABASE_URL` 에 `cobil_backup.<프로젝트 ref>` 계정의 세션 풀러(5432) 주소를 넣고, 쿼리는 `sslmode=verify-full&sslrootcert=ops/db/supabase-prod-ca-2021.crt` 로 한다. 인증서는 저장소에 들어 있는 Supabase 공개 CA 다.
- `cobil_backup` 은 쓰지 못하므로 `BACKUP_RECORD_COMPANY_ID` 비밀은 만들지 않는다. 값이 있으면 `app.backup_run` 기록이 권한 오류로 실패해 백업 전체가 실패한다. 성공 기록은 R2 의 매니페스트다.

## 전용 비공개 버킷과 키

일반 첨부파일 버킷·키와 백업 버킷·키를 분리한다. 백업 버킷의 공개 URL·공개 액세스는 끈다.
다음 서버 환경변수가 하나라도 비어 있으면 원격 백업은 실패한다.
`OBJECT_STORE`, `R2_BUCKET`, 일반 R2 키로 대체하지 않는다.

| 환경변수 | 용도 |
|---|---|
| `DATABASE_URL` | 원본 Postgres 접속(GitHub Actions 는 비밀 `BACKUP_DATABASE_URL` 을 이 이름으로 넘긴다) |
| `BACKUP_ENCRYPTION_KEY` | 32바이트 무작위 키의 Base64 인코딩 |
| `BACKUP_R2_ACCOUNT_ID` | 백업 R2 계정 |
| `BACKUP_R2_BUCKET` | 백업 전용 비공개 버킷 |
| `BACKUP_R2_ACCESS_KEY_ID` | 백업 전용 액세스 키 |
| `BACKUP_R2_SECRET_ACCESS_KEY` | 백업 전용 비밀 키 |
| `BACKUP_RECORD_COMPANY_ID` | 선택: 해당 회사의 DB 감사 기록 |
| `BACKUP_RETENTION_R2_ACCESS_KEY_ID` | 보존 정리 전용 액세스 키 |
| `BACKUP_RETENTION_R2_SECRET_ACCESS_KEY` | 보존 정리 전용 비밀 키 |

백업 키는 **백업 버킷 하나의 Object Read & Write**에만 제한한다. 계정 전체·일반 파일 버킷·
버킷 설정 변경 권한을 주지 않는다. 정리 키도 같은 버킷에 한정하고 별도 작업에만 주입한다.
R2의 Object Read & Write만으로 삭제 권한이 제외된다고 간주하지 않는다.
기존 백업의 삭제 방지는 별도 버킷 잠금 정책과 실제 삭제 거부 검증으로 확인한다.
권한 이름과 버킷 제한은 [Cloudflare 공식 문서](https://developers.cloudflare.com/r2/api/tokens/)를 따른다.

외부 송신은 기존 서버 공용 `safeFetch`를 통과한다. R2 호스트 제한·리다이렉트 거부·송신 메타 감사가 적용된다.
백업 본문은 암호화한 바이너리만 전송한다. 키·접속 URL·덤프·체크섬 값·PG 오류 원문은 로그에 남기지 않는다.
암호화 키는 서버 비밀 관리 저장소에 보관하고 버전별 복구 키도 별도 보관한다.
키를 잃으면 복원할 수 없다. 키 교체 후 새 백업과 복구 리허설을 확인한 뒤 이전 키의 보존 기간을 결정한다.

## 예약 실행과 보존

실제 예약 파일은 `.github/workflows/scheduled-jobs.yml`이다.

| 작업 | cron(UTC) | KST | 실행 명령 |
|---|---|---|---|
| `postgres-backup` | `0 * * * *` | 매시간 정각 | `node scripts/backup/run-backup.mjs` |
| `backup-retention` | `15 18 * * *` | 매일 03:15 | `node scripts/backup/prune-backups.mjs` |

수동 실행은 workflow_dispatch의 `postgres-backup`, `backup-retention`, `all`을 사용한다.
백업 작업은 Postgres 18 컨테이너에서 실행하고 실행 중인 백업을 취소하지 않는다.
실행 컨테이너는 메모리 2 GiB, 추가 swap 없이 제한한다. 초과 종료는 작업 실패로 알림 경로에 들어간다.
정리는 전용 키를 사용해 `backups/` 아래 백업 객체·매니페스트·리허설 기록 중 **30일 초과**만 삭제한다.
정확히 30일인 객체는 유지한다. 일반 파일과 알 수 없는 파일명은 삭제하지 않는다.
목록 조회·페이지 순회·삭제 실패는 작업 실패이며 성공으로 처리하지 않는다.
중단된 multipart의 서버 측 수거 정책도 R2에서 설정한다.

실패 알림 경로: GitHub Actions 실행 실패 → 저장소의 Actions 알림 구독 → 운영 담당자의 GitHub 알림/이메일.
저장소 Notifications에서 Actions 실패 알림을 켜고 담당자 수신을 사전 확인한다.
실행 페이지의 실패 단계와 Step Summary에서 백업/정리 실패를 구별한다.
비밀값을 포함한 원문 로그를 알림에 붙이지 않는다.
스케줄러 지연·비활성화·실행 누락은 실패 실행이 생기지 않을 수 있으므로 별도 감시에서
마지막 SUCCESS 매니페스트의 나이를 확인해야 한다. 시간당 cron은 RPO 보장의 증거가 아니다.
원격 Secrets·버킷 정책·실제 예약 실행·알림 수신은 운영 환경에서 따로 검증한다.

## 안전한 복구 리허설

`TARGET_DATABASE_URL`은 대상 서버의 **비어 있는 관리용 DB**다. 여기에 덤프를 복원하지 않는다.
대상 계정에는 CREATEDB와 자기가 만든 DB 삭제 권한이 필요하다.
원본·대상 모두 `pg_control_system()`으로 클러스터 식별자를 읽을 수 있어야 한다.
원본 백업 계정에는 모든 백업 대상 테이블·시퀀스·스키마를 읽고 일관된 덤프를 만들 권한이 필요하다.
회사 감사 기록을 켜면 원본의 `app.backup_run`·`app.restore_drill`에 필요한 INSERT/UPDATE 권한도 부여한다.
권한 부족·조회 오류·비어 있지 않은 대상은 거부한다.

1. 원본과 대상을 접속하여 `current_database()`, `inet_server_addr()`, `inet_server_port()`,
   `pg_control_system().system_identifier`를 읽는다. 같은 클러스터+DB면 거부한다.
   IP 별칭·IPv4/IPv6·포트 생략·URL 인코딩·쿼리 문자열은 이 비교를 우회하지 못한다.
2. 대상 관리용 DB에 사용자 테이블이 하나라도 있으면 거부한다.
3. 서비스가 무작위 `cobil_restore_drill_<32자리 hex>` DB를 TEMPLATE template0로 만든다.
4. 암호문만 임시 파일에 스트리밍하고 크기·체크섬·전체 GCM 태그를 검증한다.
   **인증이 끝나기 전에 pg_restore를 시작하지 않는다.** 평문 임시 파일은 만들지 않는다.
5. 암호문 파일 → 스트리밍 복호화 → `pg_restore --exit-on-error --single-transaction`.
   `--clean`은 사용하지 않는다. 종료 코드 1을 포함한 모든 비정상 종료는 실패다.
6. 복원된 전체 테이블 집합·각 행 수를 백업 시점 매니페스트와 비교한다. 0행도 정확히 비교한다.
   복원 시점 원본 행 수나 대상 자신과 비교하지 않는다. 누락·추가·불일치는 모두 실패다.
7. 성공·실패 모두 서비스가 만든 DB와 암호문 임시 파일을 정리한다.
   삭제 함수는 고정 접두어+32자리 hex 이름 외에는 거부한다. 정리 실패도 FAILED다.
8. 결과는 원격 `<objectKey>.restore-<drillId>.json`에 남는다.
   회사가 지정되면 `app.restore_drill`은 **원본 DB**에 기록해 임시 DB 삭제 후에도 남긴다.
   부분 복원·행 수 불일치 시 CLI도 exit 1이다.

서버 환경변수에 `TARGET_DATABASE_URL`, `BACKUP_ENCRYPTION_KEY`, 백업 전용 R2 설정을 주입한다.
원본 `DATABASE_URL`과 `OBJECT_KEY`를 지정한 뒤 실행한다.

```sh
node scripts/backup/restore-drill.mjs
```

회사 감사 백업은 `DATABASE_URL` 없이 실행할 수 없다. 플랫폼 백업은 원본 URL이 없어도
매니페스트의 원본 식별자와 행 수로 검증한다. 유효한 매니페스트가 없으면 거부한다.
분기별 리허설과 키 교체 후 리허설에서 성공 상태·검증 결과·실제 소요 시간을 보관한다.
이 명령은 데이터를 임시 DB에서 검증하고 지운다. 운영 원장으로의 비상 복구는 별도 승인된 절차로 수행한다.

## 로컬 검증과 자원

단위/PG 시험은 API 옵션 `storageDir`로만 로컬 저장을 명시한다. 운영 환경변수의 로컬 설정으로
원격 백업 요구를 우회할 수 없다. 로컬 시험은 원격 R2·실제 cron·알림 수신의 증거가 아니다.
복원은 암호문 크기만큼 임시 디스크 공간이 필요하다. 백업에는 덤프 임시 파일이 필요 없다.
애플리케이션 버퍼의 크기와 측정값은 `REPORT_PGR13-OPSFIX.md`를 참조한다.

```sh
node scripts/backup/measure-stream.mjs 512
```

이 측정은 합성 512 MiB를 로컬에 암호화해 쓰고 스트리밍 복호화한다.
실제 DB 크기·pg_dump 프로세스·R2 네트워크 지연에 대한 부하 시험을 대신하지 않는다.
