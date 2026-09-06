# 코빌원(MY-DB) 크론 및 백업 운영 가이드 (Operations Runbook)

## 1. 개요 및 스케줄러 아키텍처
코빌원의 배치 및 백업 작업은 Vercel Serverless Function 실행 제약(Hobby 플랜 크론 등록 수 한도 및 타임아웃 방어)을 해결하기 위해 **GitHub Actions 스케줄러**와 **Vercel Cron**을 이원화하여 운영합니다.

- **GitHub Actions (주 스케줄러)**: 데이터 무결성을 위한 일일 백업, 월간 스냅샷 5종 순차 실행, 10분 주기 트랜잭션 디스패처, 실패 시 메일 알림.
- **Vercel Cron (보조 및 보존 주기 관리)**: 법적 보존 연한 관리(SAR 파기, WORM 아카이브/파기), 일일 감사로그 정리, 일일 브리핑.

---

## 2. 등록된 크론 작업 전체 목록

| 잡 이름 | 메서드 | 스케줄러 | 주기 (UTC / KST) | API 엔드포인트 | 주요 기능 및 역할 |
|---|---|---|---|---|---|
| `firestore-backup` | `POST` | **GitHub Actions** | `0 18 * * *`<br>(매일 KST 03:00) | `/api/cron/firestore-backup` | Firestore 전체 데이터를 GCS 버킷(`gs://$FIRESTORE_BACKUP_BUCKET`)으로 익스포트 백업 및 `SystemLogs` 기록 |
| `finance-snapshot` | `GET` | **GitHub Actions** | `30 18 * * *`<br>(매일 KST 03:30, 1/5) | `/api/cron/finance-snapshot` | 전사 월간 재무/회계 마감 스냅샷 생성 |
| `hr-snapshot` | `GET` | **GitHub Actions** | `30 18 * * *`<br>(매일 KST 03:30, 2/5) | `/api/cron/hr-snapshot` | 전사 월간 인사/근태 통계 스냅샷 생성 |
| `inventory-snapshot` | `POST` | **GitHub Actions** | `30 18 * * *`<br>(매일 KST 03:30, 3/5) | `/api/cron/inventory-snapshot` | 배치 커서 기반 전사 월간 재고 수불 스냅샷 생성 |
| `production-snapshot` | `GET` | **GitHub Actions** | `30 18 * * *`<br>(매일 KST 03:30, 4/5) | `/api/cron/production-snapshot` | 전사 월간 MES 생산 실적 및 BOM 통계 스냅샷 생성 |
| `sales-snapshot` | `GET` | **GitHub Actions** | `30 18 * * *`<br>(매일 KST 03:30, 5/5) | `/api/cron/sales-snapshot` | 전사 월간 영업 수주/매출 실적 스냅샷 생성 |
| `minutely-dispatcher` | `GET` / `POST` | **GitHub Actions** / Vercel | `*/10 * * * *`<br>(매 10분마다) | `/api/cron/minutely-dispatcher` | 오프라인 트랜잭션(Outbox) 릴레이 및 OCR 타임아웃 환불 스윕 일괄 트리거 |
| `outbox-relay` | `GET` | **GitHub Actions** / 디스패처 | `0 * * * *`<br>(매 시간 정각) | `/api/cron/outbox-relay` | 오프라인 큐 트랜잭션(PostgreSQL/Firestore) 동기화 릴레이 |
| `sweep-ocr-jobs` | `GET` | **GitHub Actions** / 디스패처 | `0 * * * *`<br>(매 시간 정각) | `/api/cron/sweep-ocr-jobs` | 타임아웃 미완료 OCR 작업 감지 및 AI 토큰 자동 환불 |
| `sweep-audit-logs` | `GET` | **Vercel** | `0 17 * * *`<br>(매일 KST 02:00) | `/api/cron/sweep-audit-logs` | 30일 경과 일반 감사로그 정리 |
| `daily-briefing` | `GET` | **Vercel** | `0 14 * * *`<br>(매일 KST 23:00) | `/api/cron/daily-briefing` | 경영진 일일 비즈니스 요약 브리핑 생성 |
| `purge-expired-sar` | `GET` | **Vercel** | `0 9 * * *`<br>(매일 KST 18:00) | `/api/cron/purge-expired-sar` | 만료된 개인정보 열람청구(SAR) 데이터 영구 파기 |
| `worm-log-archive` | `GET` | **Vercel** | `0 2 * * *`<br>(매일 KST 11:00) | `/api/cron/worm-log-archive` | 5년 경과 WORM 불변 로그 아카이브로 이전 |
| `worm-log-purge` | `GET` | **Vercel** | `0 3 * * *`<br>(매일 KST 12:00) | `/api/cron/worm-log-purge` | 10년 법정 보존 기한 경과 WORM 로그 최종 파기 |

---

## 3. 시크릿 3종 등록 위치 및 사전 설정

안전한 크론 실행 및 클라우드 백업을 위해 3가지 필수 환경변수/시크릿이 등록되어 있어야 합니다.

### (1) `CRON_SECRET`
- **역할**: 크론 엔드포인트의 무단 외부 호출을 방지하기 위한 Bearer 토큰.
- **등록 위치 1 (Vercel)**: Vercel Dashboard → `MY-DB` 프로젝트 → **Settings** → **Environment Variables** → Key: `CRON_SECRET`
- **등록 위치 2 (GitHub)**: GitHub 저장소 (`eorldjq2000-create/MY-DB`) → **Settings** → **Secrets and variables** → **Actions** → **Repository secrets** → Name: `CRON_SECRET` (Vercel에 등록한 값과 동일해야 함)

### (2) `PROD_URL`
- **역할**: GitHub Actions에서 호출할 배포 프로덕션 도메인 URL.
- **등록 위치 (GitHub)**: GitHub 저장소 (`eorldjq2000-create/MY-DB`) → **Settings** → **Secrets and variables** → **Actions** → **Repository secrets** → Name: `PROD_URL`
- **형식**: `https://<배포도메인>` (끝에 슬래시 `/` 제외, 예: `https://my-db.cobil.kr`)

### (3) `FIRESTORE_BACKUP_BUCKET`
- **역할**: Firestore `exportDocuments` REST API가 데이터를 덤프할 Google Cloud Storage(GCS) 버킷 이름.
- **등록 위치 (Vercel)**: Vercel Dashboard → `MY-DB` 프로젝트 → **Settings** → **Environment Variables** → Key: `FIRESTORE_BACKUP_BUCKET`
- **값 예시**: `cobilone-firestore-backup` (접두사 `gs://` 생략 가능, 코드에서 자동 보정)
- **GCP 권한 사전 작업**:
  - GCS 버킷 생성 (예: 리전 `asia-northeast3` 서울)
  - Firebase 서비스 계정(`FIREBASE_CLIENT_EMAIL`)에 아래 역할 부여:
    1. `roles/storage.objectAdmin` (Storage 객체 관리자 - 백업 버킷 대상)
    2. `roles/datastore.importExportAdmin` (Cloud Datastore 가져오기 내보내기 관리자)

---

## 4. 백업 데이터 복원 절차 (`gcloud firestore import`)

비상 상황(데이터 훼손, 실수로 인한 삭제 등) 발생 시 Google Cloud SDK(`gcloud`)를 사용하여 특정 시점의 백업 데이터를 복원합니다.

### 4-1. 복원 사전 준비
```bash
# 1. GCP 계정 로그인 및 대상 프로젝트 설정
gcloud auth login
gcloud config set project <FIREBASE_PROJECT_ID>

# 2. GCS 버킷 내 백업 디렉터리 목록 조회
gsutil ls gs://<FIRESTORE_BACKUP_BUCKET>/
```

### 4-2. 전체 데이터베이스 복원
```bash
# 백업 생성 시 발급된 폴더명(또는 timestamp 디렉터리)을 지정하여 전체 복원
gcloud firestore import gs://<FIRESTORE_BACKUP_BUCKET>/<백업_디렉터리_경로>
```

### 4-3. 특정 컬렉션만 선택 복원
```bash
# 특정 컬렉션(예: Companies, Items)만 선별 복원하는 경우
gcloud firestore import gs://<FIRESTORE_BACKUP_BUCKET>/<백업_디렉터리_경로> \
  --collection-ids='Companies','Items','WarehouseStocks'
```

> **주의**: 복원 작업은 기존 문서가 이미 존재하는 경우 해당 문서를 덮어씁니다. 대규모 복원 전 반드시 스테이징 환경에서 무결성을 교차 검증하십시오.

---

## 5. 실패 시 점검 순서 (Troubleshooting Runbook)

GitHub Actions 워크플로가 실패하거나 실패 알림 메일을 받았을 때 다음 4단계를 순차 점검합니다.

### 1단계: GitHub Actions 워크플로 실행 로그 및 Step Summary 확인
1. GitHub 저장소의 **Actions** 탭으로 이동합니다.
2. 실패한 `Scheduled Cron Jobs` 실행을 클릭합니다.
3. 상단 **Summary** 섹션에서 `Firestore Backup Summary`의 `Operation Name`을 확인합니다.
4. 실패한 스텝의 HTTP 응답 코드를 확인합니다:
   - `401 Unauthorized`: GitHub Secrets의 `CRON_SECRET`과 Vercel의 `CRON_SECRET`이 일치하지 않음.
   - `503 BACKUP_BUCKET_NOT_CONFIGURED`: Vercel 환경변수에 `FIRESTORE_BACKUP_BUCKET`이 누락됨.
   - `403 Forbidden` / `400 Bad Request`: GCP IAM 권한 부족 (서비스 계정에 `roles/datastore.importExportAdmin` 또는 GCS 버킷 쓰기 권한 누락).
   - `500 Internal Server Error`: `FIREBASE_PRIVATE_KEY` 등 자격 증명 포맷 오류.

### 2단계: Firestore `SystemLogs` (type: `backup`) 컬렉션 조회
- 백업 라우트는 실행 시 성공 및 실패 결과를 Firestore `SystemLogs` 컬렉션에 영구 기록합니다.
- Firebase Console → Firestore Database → `SystemLogs` 조회:
  - `type`: `"backup"`
  - `status`: `"FAIL"`
  - `error`: 구글 클라우드 API 응답 원문 또는 시스템 에러 메시지 확인.

### 3단계: Vercel Function Runtime Logs 점검
- Vercel Dashboard → `MY-DB` → **Logs** 탭 진입.
- 필터에 `[CRON_FIRESTORE_BACKUP_ERROR]` 또는 `[CRON_FIRESTORE_BACKUP_EXCEPTION]` 검색.
- 스택 트레이스 및 API 타임아웃 여부 확인.

### 4단계: 수동 즉시 트리거 (Workflow Dispatch)
- 오류 조치 완료 후 GitHub Actions 탭에서 `Scheduled Cron Jobs` 워크플로를 선택하고 **Run workflow** 버튼을 클릭하여 개별 작업을 수동 실행(choice: `firestore-backup` 등)하여 즉시 복구 여부를 테스트합니다.

---

## 6. 워크플로 HTTP 메서드 정합 및 자동 검증 (B0-2)
- **메서드 정합**: `finance-snapshot`, `hr-snapshot`, `production-snapshot`, `sales-snapshot` 4개 스냅샷 및 `outbox-relay`, `sweep-ocr-jobs` 라우트의 `GET` 메서드 핸들러 구현에 맞추어 GitHub Actions 워크플로(`.github/workflows/scheduled-jobs.yml`)의 curl 트리거 옵션을 `-X GET`으로 정합 완료.
- **상태 코드 요약**: 스냅샷 실행 각 스텝에 `-w '%{http_code}'`를 추가하여 GitHub Actions 실행 요약(`$GITHUB_STEP_SUMMARY`) 및 콘솔 로그에 HTTP 응답 코드를 투명하게 기록.
- **기계적 무결성 검증**: `scripts/check-workflow-methods.mjs` 스크립트를 통해 워크플로에 선언된 모든 크론 curl 호출(14개)의 HTTP 메서드가 실제 백엔드 라우트 핸들러의 export 함수와 100% 일치함을 기계적으로 자동 검증.

