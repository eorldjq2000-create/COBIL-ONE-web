# COBIL-ONE Postgres 백업 및 복구 운영 매뉴얼

본 문서는 Supabase Postgres PITR(월 $100) 대신 월 $1 미만 비용으로 1시간 주기 백업, AES-256-GCM 암호화, Cloudflare R2 원격 보관 및 분기별 복구 리허설을 운영하기 위한 표준 가이드입니다.

---

## 1. 아키텍처 개요

1. **덤프 엔진**: `pg_dump -Fc` (PostgreSQL Custom Format, 압축 포함).
2. **외과적 스트림 암호화**: Node.js 내장 `crypto`의 **AES-256-GCM** 암호화 (IV 12B + Auth Tag 16B). 평문 덤프는 디스크에 남기지 않고 메모리/스트림 파이프라인에서 즉시 암호화.
3. **무결성 검증**: SHA-256 체크섬 대조 및 AES-256-GCM 인증 태그를 통해 변조 시 복구 즉시 차단.
4. **감사 추적 및 매니페스트**: 모든 백업 시 객체 옆에 `<object_key>.manifest.json`(시작·종료 시각, 상태, 객체 키, 크기, 체크섬, 행 수)을 동봉 저장하며 서버 로그에 기록. `BACKUP_RECORD_COMPANY_ID` 환경변수 또는 옵션 지정 시 해당 회사의 `app.backup_run` 및 `app.restore_drill` 테이블에 추가 감사 기록 연동. (미지정 시 테넌트 데이터 오염을 차단하기 위해 DB 감사 테이블에 기록하지 않고 매니페스트와 서버 로그로만 관리)

---

## 2. Cloudflare R2 버킷 분리 및 최소 권한 원칙

- **일반 버킷 (`cobilone-assets`)**: 사용자 첨부파일, 전표 이미지, 영수증 (공개/조회 허용).
- **백업 전용 버킷 (`cobil-pg-backups`)**: 데이터베이스 백업 덤프 전용 (완전 비공개).

### API 토큰 권한 격리
- **1시간 백업 런타임 토큰**: `Object Read & Write`만 허용 (`Delete` 권한 차단). 악의적인 공격자가 백업 스크립트 권한을 탈취해도 기존 백업을 일괄 삭제할 수 없습니다.
- **30일 보존 정리 토큰**: 별도의 격리된 주간 정리 배치 또는 R2 Lifecycle Rule에서만 삭제를 수행.

---

## 3. 무료 예약 실행 (스케줄러) 구성 방안

### 방안 A: Cloudflare Workers Cron Trigger (권장)
- Cloudflare 무료 티어(일 100,000회 무료)를 활용하여 1시간마다 Worker 실행 (`0 * * * *`).
- Worker에서 백업 트리거 API를 호출하거나 컨테이너 배치 실행.

### 방안 B: GitHub Actions Scheduled Workflow
- `.github/workflows/db-backup.yml`에 cron: `0 * * * *` 등록.
- 저장소 Secrets에 `DATABASE_URL`, `BACKUP_ENCRYPTION_KEY`, R2 인증 정보 등록 후 `node scripts/backup/run-backup.mjs` 실행.

### 방안 C: 외부 무료 크론 서비스 (cron-job.org)
- cron-job.org에서 1시간마다 보안 토큰 헤더(`CRON_SECRET`)를 동봉하여 내부 백업 엔드포인트 호출.

---

## 4. 백업 암호화 키 관리 규정

- **규격**: 32바이트 랜덤 바이트를 Base64로 인코딩한 문자열 (`openssl rand -base64 32`).
- **환경변수명**: `BACKUP_ENCRYPTION_KEY`
- **보안 수칙**:
  - 소스코드, 커밋 내역, 빌드 아티팩트, 로그, 오류 리포트, 메신저에 키 값을 절대 기록하지 않습니다.
  - 1Password / Vault 및 프로덕션 환경변수 매니저에 격리 저장합니다.
  - **주의**: 키를 분실하면 암호학적으로 복구가 불가능합니다.

---

## 5. 분기별 복구 리허설 및 긴급 복구 절차

### 5.1 사전 준비
- 복구 테스트 전용 샌드박스 DB를 생성합니다. (운영 DB 덮어쓰기 방지)
```bash
createdb -h 127.0.0.1 -U postgres cobil_restore_sandbox
```

### 5.2 복구 리허설 스크립트 실행
```bash
export TARGET_DATABASE_URL="postgres://postgres:password@127.0.0.1:5432/cobil_restore_sandbox"
export BACKUP_ENCRYPTION_KEY="<base64-32byte-key>"
# 최근 성공한 백업 자동 조회 또는 특정 키 지정
export OBJECT_KEY="backups/2026/11/2026-11-08T15-00-00.pgdump.enc"
node scripts/backup/restore-drill.mjs
```

### 5.3 수동 비상 복구 명령 (사람이 직접 수행할 때)
1. R2 버킷에서 대상 백업 파일 다운로드 (`backup.pgdump.enc`).
2. 복호화 도구(`decryptBackupBuffer`)를 통해 평문 덤프로 복호화.
3. `pg_restore`를 사용하여 대상 데이터베이스로 원복:
```bash
pg_restore -h <DB_HOST> -p 5432 -U postgres -d <TARGET_DB> --clean --if-exists --no-owner --no-privileges backup.pgdump
```
4. `app.restore_drill` 테이블에 복구 결과(소요 시간, 복원 행 수, 성공 여부)를 기록합니다.
