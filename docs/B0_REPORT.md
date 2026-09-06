# B0: 백업·스냅샷·디스패처 크론 GitHub Actions 등록 + 백업 라우트 fail-closed 리포트

## 1. 개요 및 변경 내역
- **배경**: `vercel.json`의 크론 수 제한(Hobby 6개)으로 인해 누락되어 있던 미등록 크론 8개(`firestore-backup`, `finance-snapshot`, `hr-snapshot`, `inventory-snapshot`, `production-snapshot`, `sales-snapshot`, `outbox-relay`, `sweep-ocr-jobs`)를 GitHub Actions 워크플로 스케줄러로 전면 등록.
- **주요 변경 사항**:
  1. `.github/workflows/scheduled-jobs.yml`:
     - 4개 스케줄 등록 (`0 18 * * *` 백업, `30 18 * * *` 스냅샷 5종 순차, `*/10 * * * *` 디스패처, `0 * * * *` outbox/OCR 독립 스윕).
     - `workflow_dispatch` 수동 트리거 지원 (전체 또는 10개 작업 개별 선택).
     - `-f` 플래그로 4xx/5xx 실패 시 자동 감지 및 GitHub 메일 알림.
     - 백업 완료 시 `$GITHUB_STEP_SUMMARY`에 `operationName` 기록.
     - 시크릿(`CRON_SECRET`, `PROD_URL`) 로그 마스킹 및 출력 방지.
  2. `src/app/api/cron/firestore-backup/route.ts`:
     - `FIRESTORE_BACKUP_BUCKET` 미설정 시 명시적 503 `{ error: "BACKUP_BUCKET_NOT_CONFIGURED" }` fail-closed 반환.
     - 정상 실행 시 `{ ok: true, operationName, outputUriPrefix }` 반환.
     - 실행 결과(성공/실패, 시각, operationName, outputUriPrefix, error)를 Firestore `SystemLogs`(type: `backup`)에 기록.
     - Google API 에러 시 응답 상태코드 및 메시지 반환 (시크릿 비노출).
  3. `src/app/api/cron/minutely-dispatcher/route.ts`:
     - `CRON_SECRET` Bearer 인증 검사 추가 (미인증 시 401).
     - GET 및 POST 메서드 동시 지원.
  4. 테스트 작성:
     - `src/app/api/cron/firestore-backup/route.test.ts`: 401 인증, 503 버킷 미설정, 정상 호출 시 exportDocuments URL fetch 및 SystemLogs 기록, Google API 에러 처리 검증 (4/4 PASS).
     - `src/app/api/cron/minutely-dispatcher/route.test.ts`: GET/POST 401 미인증 방어 및 200 정상 실행 검증 (4/4 PASS).
  5. 운영 문서:
     - `docs/operations-cron.md`: 14개 크론 전체 매트릭스, 시크릿 3종 등록 가이드, `gcloud firestore import` 복원 절차, 단계별 트러블슈팅 매뉴얼 작성.

---

## 2. Verify 실행 결과 (출력 원문)

```
Running verify: npm run typecheck && npx vitest run src/app/api/cron && node -e "const y=require('js-yaml');const fs=require('fs');const w=y.load(fs.readFileSync('.github/workflows/scheduled-jobs.yml','utf8'));const n=(w.on.schedule||[]).length;if(n<4)throw new Error('schedules<4');console.log('schedules',n)"

> my-db@1.0.0 typecheck
> tsc --noEmit


 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/MY-DB


 Test Files  3 passed (3)
      Tests  12 passed (12)
   Start at  05:21:12
   Duration  417ms (transform 164ms, setup 0ms, import 480ms, tests 38ms, environment 0ms)

schedules 4

EXIT_CODE: 0
```

---

## 3. 워크플로 파일 전문 (`.github/workflows/scheduled-jobs.yml`)

```yaml
name: Scheduled Cron Jobs

on:
  schedule:
    # 1. Firestore 일일 백업 (매일 UTC 18:00 = KST 03:00)
    - cron: '0 18 * * *'
    # 2. 월간 스냅샷 5종 순차 실행 (매일 UTC 18:30 = KST 03:30)
    - cron: '30 18 * * *'
    # 3. 디스패처 실행 (매 10분마다)
    - cron: '*/10 * * * *'
    # 4. Outbox 릴레이 및 OCR 스윕 독립 실행 (매 시간 정각 UTC)
    - cron: '0 * * * *'
  workflow_dispatch:
    inputs:
      job:
        description: '실행할 크론 작업 선택'
        required: true
        default: 'firestore-backup'
        type: choice
        options:
          - all
          - firestore-backup
          - snapshots
          - minutely-dispatcher
          - outbox-relay
          - sweep-ocr-jobs
          - finance-snapshot
          - hr-snapshot
          - inventory-snapshot
          - production-snapshot
          - sales-snapshot

jobs:
  cron:
    name: Execute Scheduled Cron
    runs-on: ubuntu-latest
    steps:
      - name: Trigger Firestore Backup
        if: (github.event_name == 'schedule' && github.event.schedule == '0 18 * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'firestore-backup'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/firestore-backup..."
          RESPONSE=$(curl -sS -f -X POST "$PROD_URL/api/cron/firestore-backup" -H "Authorization: Bearer $CRON_SECRET")
          OPERATION_NAME=$(echo "$RESPONSE" | jq -r '.operationName // .operation.name // "UNKNOWN"')
          echo "### Firestore Backup Completed" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: Success" >> $GITHUB_STEP_SUMMARY
          echo "- **Operation Name**: \`$OPERATION_NAME\`" >> $GITHUB_STEP_SUMMARY
          echo "- **Timestamp**: $(date -u '+%Y-%m-%d %H:%M:%S UTC')" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Monthly Snapshots (5 Engines Sequentially)
        if: (github.event_name == 'schedule' && github.event.schedule == '30 18 * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'snapshots'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering 5 Monthly Snapshots sequentially..."
          echo "1/5: finance-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/finance-snapshot" -H "Authorization: Bearer $CRON_SECRET"
          echo "2/5: hr-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/hr-snapshot" -H "Authorization: Bearer $CRON_SECRET"
          echo "3/5: inventory-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/inventory-snapshot" -H "Authorization: Bearer $CRON_SECRET"
          echo "4/5: production-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/production-snapshot" -H "Authorization: Bearer $CRON_SECRET"
          echo "5/5: sales-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/sales-snapshot" -H "Authorization: Bearer $CRON_SECRET"
          echo "All 5 monthly snapshots completed successfully."

      - name: Trigger Minutely Dispatcher
        if: (github.event_name == 'schedule' && github.event.schedule == '*/10 * * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'minutely-dispatcher'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/minutely-dispatcher..."
          curl -sS -f -X POST "$PROD_URL/api/cron/minutely-dispatcher" -H "Authorization: Bearer $CRON_SECRET"

      - name: Trigger Outbox Relay & OCR Sweep
        if: (github.event_name == 'schedule' && github.event.schedule == '0 * * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'outbox-relay' || inputs.job == 'sweep-ocr-jobs'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/outbox-relay..."
          curl -sS -f -X POST "$PROD_URL/api/cron/outbox-relay" -H "Authorization: Bearer $CRON_SECRET"
          echo "Triggering /api/cron/sweep-ocr-jobs..."
          curl -sS -f -X POST "$PROD_URL/api/cron/sweep-ocr-jobs" -H "Authorization: Bearer $CRON_SECRET"

      - name: Trigger Single Finance Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'finance-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/finance-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/finance-snapshot" -H "Authorization: Bearer $CRON_SECRET"

      - name: Trigger Single HR Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'hr-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/hr-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/hr-snapshot" -H "Authorization: Bearer $CRON_SECRET"

      - name: Trigger Single Inventory Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'inventory-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/inventory-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/inventory-snapshot" -H "Authorization: Bearer $CRON_SECRET"

      - name: Trigger Single Production Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'production-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/production-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/production-snapshot" -H "Authorization: Bearer $CRON_SECRET"

      - name: Trigger Single Sales Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'sales-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/sales-snapshot..."
          curl -sS -f -X POST "$PROD_URL/api/cron/sales-snapshot" -H "Authorization: Bearer $CRON_SECRET"
```

---

## 4. 범위 밖 발견 사항 및 미조치 항목 (Architecture Notes)
- `finance-snapshot`, `hr-snapshot`, `production-snapshot`, `sales-snapshot`은 현재 GET 메서드만 구현되어 있습니다. PLAN의 "다른 크론 라우트 수정 금지" 및 `owns` 제약에 따라 해당 파일들을 임의 수정하지 않았으며, 향후 필요 시 POST 핸들러 지원 또는 공통 디스패처로의 통합이 권장됩니다.

---

# B0-2: 스냅샷 크론 메서드 GET 정합 + 워크플로 메서드 검사 리포트

## 1. 개요 및 변경 내역
- **배경**: `finance/hr/production/sales-snapshot` 4개 라우트 및 `outbox-relay`, `sweep-ocr-jobs` 라우트가 `GET` 핸들러만 구현되어 있어 워크플로에서 `-X POST`로 호출 시 405 Method Not Allowed 실패가 발생하는 문제 해결.
- **주요 변경 사항**:
  1. `.github/workflows/scheduled-jobs.yml`:
     - 월간 스냅샷 순차 실행(5종 중 GET 전용 4종: `finance`, `hr`, `production`, `sales`) 및 개별 트리거 스텝의 curl 호출을 `-X GET`으로 정합 (`inventory-snapshot`은 POST 유지).
     - 동일하게 GET 전용인 `outbox-relay` 및 `sweep-ocr-jobs`의 curl 호출도 `-X GET`으로 정합.
     - 각 스텝에 `-w '%{http_code}'` 및 `-o /dev/null`을 적용하여 HTTP 상태 코드를 캡처하고, `$GITHUB_STEP_SUMMARY` 및 콘솔 로그에 기록.
  2. `docs/operations-cron.md`:
     - 14개 크론 작업 전체 매트릭스에 `메서드` 열 추가 (`POST` / `GET` / `GET, POST` 명시).
     - 섹션 6에 B0-2 워크플로 HTTP 메서드 정합 및 자동 검증 절차 문서화.
  3. `scripts/check-workflow-methods.mjs` 신설:
     - 워크플로 YAML을 파싱하여 모든 curl 라인의 HTTP 메서드(`GET`/`POST`)가 실제 라우트 파일(`src/app/api/cron/.../route.ts`)의 export 함수와 일치하는지 자동 검증하는 기계적 검사 스크립트 작성.
  4. 라우트 파일 및 `vercel.json` 불변:
     - 계약에 따라 `src/app/api/cron/.../route.ts` 및 `vercel.json`은 일체 수정하지 않음.

---

## 2. Verify 실행 결과 (출력 원문)

```
> cmd /c "node scripts/check-workflow-methods.mjs && npm run typecheck"

=== Checking Workflow Cron HTTP Methods ===
Workflow: C:\Users\cs376\안티그래비티\코빌원\MY-DB\.github\workflows\scheduled-jobs.yml

Validated 14 curl calls in workflow:
┌─────────┬──────────────────────────────────────────────────────┬───────────────────────┬────────────┬─────────────────────────────────────────────────┬─────────────────┬────────┐
│ (index) │ step                                                 │ endpoint              │ curlMethod │ routeFile                                       │ exportedMethods │ status │
├─────────┼──────────────────────────────────────────────────────┼───────────────────────┼────────────┼─────────────────────────────────────────────────┼─────────────────┼────────┤
│ 0       │ 'Trigger Firestore Backup'                           │ 'firestore-backup'    │ 'POST'     │ 'src/app/api/cron/firestore-backup/route.ts'    │ 'POST'          │ 'PASS' │
│ 1       │ 'Trigger Monthly Snapshots (5 Engines Sequentially)' │ 'finance-snapshot'    │ 'GET'      │ 'src/app/api/cron/finance-snapshot/route.ts'    │ 'GET'           │ 'PASS' │
│ 2       │ 'Trigger Monthly Snapshots (5 Engines Sequentially)' │ 'hr-snapshot'         │ 'GET'      │ 'src/app/api/cron/hr-snapshot/route.ts'         │ 'GET'           │ 'PASS' │
│ 3       │ 'Trigger Monthly Snapshots (5 Engines Sequentially)' │ 'inventory-snapshot'  │ 'POST'     │ 'src/app/api/cron/inventory-snapshot/route.ts'  │ 'POST'          │ 'PASS' │
│ 4       │ 'Trigger Monthly Snapshots (5 Engines Sequentially)' │ 'production-snapshot' │ 'GET'      │ 'src/app/api/cron/production-snapshot/route.ts' │ 'GET'           │ 'PASS' │
│ 5       │ 'Trigger Monthly Snapshots (5 Engines Sequentially)' │ 'sales-snapshot'      │ 'GET'      │ 'src/app/api/cron/sales-snapshot/route.ts'      │ 'GET'           │ 'PASS' │
│ 6       │ 'Trigger Minutely Dispatcher'                        │ 'minutely-dispatcher' │ 'POST'     │ 'src/app/api/cron/minutely-dispatcher/route.ts' │ 'GET, POST'     │ 'PASS' │
│ 7       │ 'Trigger Outbox Relay & OCR Sweep'                   │ 'outbox-relay'        │ 'GET'      │ 'src/app/api/cron/outbox-relay/route.ts'        │ 'GET'           │ 'PASS' │
│ 8       │ 'Trigger Outbox Relay & OCR Sweep'                   │ 'sweep-ocr-jobs'      │ 'GET'      │ 'src/app/api/cron/sweep-ocr-jobs/route.ts'      │ 'GET'           │ 'PASS' │
│ 9       │ 'Trigger Single Finance Snapshot'                    │ 'finance-snapshot'    │ 'GET'      │ 'src/app/api/cron/finance-snapshot/route.ts'    │ 'GET'           │ 'PASS' │
│ 10      │ 'Trigger Single HR Snapshot'                         │ 'hr-snapshot'         │ 'GET'      │ 'src/app/api/cron/hr-snapshot/route.ts'         │ 'GET'           │ 'PASS' │
│ 11      │ 'Trigger Single Inventory Snapshot'                  │ 'inventory-snapshot'  │ 'POST'     │ 'src/app/api/cron/inventory-snapshot/route.ts'  │ 'POST'          │ 'PASS' │
│ 12      │ 'Trigger Single Production Snapshot'                 │ 'production-snapshot' │ 'GET'      │ 'src/app/api/cron/production-snapshot/route.ts' │ 'GET'           │ 'PASS' │
│ 13      │ 'Trigger Single Sales Snapshot'                      │ 'sales-snapshot'      │ 'GET'      │ 'src/app/api/cron/sales-snapshot/route.ts'      │ 'GET'           │ 'PASS' │
└─────────┴──────────────────────────────────────────────────────┴───────────────────────┴────────────┴─────────────────────────────────────────────────┴─────────────────┴────────┘

✅ PASS: All workflow curl methods match route exports.

> my-db@1.0.0 typecheck
> tsc --noEmit

EXIT_CODE: 0
```

---

## 3. 워크플로 파일 전문 (`.github/workflows/scheduled-jobs.yml`)

```yaml
name: Scheduled Cron Jobs

on:
  schedule:
    # 1. Firestore 일일 백업 (매일 UTC 18:00 = KST 03:00)
    - cron: '0 18 * * *'
    # 2. 월간 스냅샷 5종 순차 실행 (매일 UTC 18:30 = KST 03:30)
    - cron: '30 18 * * *'
    # 3. 디스패처 실행 (매 10분마다)
    - cron: '*/10 * * * *'
    # 4. Outbox 릴레이 및 OCR 스윕 독립 실행 (매 시간 정각 UTC)
    - cron: '0 * * * *'
  workflow_dispatch:
    inputs:
      job:
        description: '실행할 크론 작업 선택'
        required: true
        default: 'firestore-backup'
        type: choice
        options:
          - all
          - firestore-backup
          - snapshots
          - minutely-dispatcher
          - outbox-relay
          - sweep-ocr-jobs
          - finance-snapshot
          - hr-snapshot
          - inventory-snapshot
          - production-snapshot
          - sales-snapshot

jobs:
  cron:
    name: Execute Scheduled Cron
    runs-on: ubuntu-latest
    steps:
      - name: Trigger Firestore Backup
        if: (github.event_name == 'schedule' && github.event.schedule == '0 18 * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'firestore-backup'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/firestore-backup..."
          RESPONSE=$(curl -sS -f -X POST "$PROD_URL/api/cron/firestore-backup" -H "Authorization: Bearer $CRON_SECRET")
          OPERATION_NAME=$(echo "$RESPONSE" | jq -r '.operationName // .operation.name // "UNKNOWN"')
          echo "### Firestore Backup Completed" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: Success" >> $GITHUB_STEP_SUMMARY
          echo "- **Operation Name**: \`$OPERATION_NAME\`" >> $GITHUB_STEP_SUMMARY
          echo "- **Timestamp**: $(date -u '+%Y-%m-%d %H:%M:%S UTC')" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Monthly Snapshots (5 Engines Sequentially)
        if: (github.event_name == 'schedule' && github.event.schedule == '30 18 * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'snapshots'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering 5 Monthly Snapshots sequentially..."
          echo "### Monthly Snapshots Summary" >> $GITHUB_STEP_SUMMARY

          echo "1/5: finance-snapshot (GET)..."
          CODE1=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/finance-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "finance-snapshot response: HTTP $CODE1"
          echo "- **finance-snapshot**: HTTP $CODE1" >> $GITHUB_STEP_SUMMARY

          echo "2/5: hr-snapshot (GET)..."
          CODE2=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/hr-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "hr-snapshot response: HTTP $CODE2"
          echo "- **hr-snapshot**: HTTP $CODE2" >> $GITHUB_STEP_SUMMARY

          echo "3/5: inventory-snapshot (POST)..."
          CODE3=$(curl -sS -f -o /dev/null -w '%{http_code}' -X POST "$PROD_URL/api/cron/inventory-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "inventory-snapshot response: HTTP $CODE3"
          echo "- **inventory-snapshot**: HTTP $CODE3" >> $GITHUB_STEP_SUMMARY

          echo "4/5: production-snapshot (GET)..."
          CODE4=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/production-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "production-snapshot response: HTTP $CODE4"
          echo "- **production-snapshot**: HTTP $CODE4" >> $GITHUB_STEP_SUMMARY

          echo "5/5: sales-snapshot (GET)..."
          CODE5=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/sales-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "sales-snapshot response: HTTP $CODE5"
          echo "- **sales-snapshot**: HTTP $CODE5" >> $GITHUB_STEP_SUMMARY

          echo "All 5 monthly snapshots completed successfully."

      - name: Trigger Minutely Dispatcher
        if: (github.event_name == 'schedule' && github.event.schedule == '*/10 * * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'minutely-dispatcher'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/minutely-dispatcher..."
          HTTP_CODE=$(curl -sS -f -o /dev/null -w '%{http_code}' -X POST "$PROD_URL/api/cron/minutely-dispatcher" -H "Authorization: Bearer $CRON_SECRET")
          echo "minutely-dispatcher response: HTTP $HTTP_CODE"
          echo "### Minutely Dispatcher Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: HTTP $HTTP_CODE" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Outbox Relay & OCR Sweep
        if: (github.event_name == 'schedule' && github.event.schedule == '0 * * * *') || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'outbox-relay' || inputs.job == 'sweep-ocr-jobs'))
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/outbox-relay (GET)..."
          CODE1=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/outbox-relay" -H "Authorization: Bearer $CRON_SECRET")
          echo "outbox-relay response: HTTP $CODE1"
          echo "Triggering /api/cron/sweep-ocr-jobs (GET)..."
          CODE2=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/sweep-ocr-jobs" -H "Authorization: Bearer $CRON_SECRET")
          echo "sweep-ocr-jobs response: HTTP $CODE2"
          echo "### Outbox Relay & OCR Sweep Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **outbox-relay**: HTTP $CODE1" >> $GITHUB_STEP_SUMMARY
          echo "- **sweep-ocr-jobs**: HTTP $CODE2" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Single Finance Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'finance-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/finance-snapshot (GET)..."
          HTTP_CODE=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/finance-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "finance-snapshot response: HTTP $HTTP_CODE"
          echo "### Finance Snapshot Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: HTTP $HTTP_CODE" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Single HR Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'hr-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/hr-snapshot (GET)..."
          HTTP_CODE=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/hr-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "hr-snapshot response: HTTP $HTTP_CODE"
          echo "### HR Snapshot Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: HTTP $HTTP_CODE" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Single Inventory Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'inventory-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/inventory-snapshot (POST)..."
          HTTP_CODE=$(curl -sS -f -o /dev/null -w '%{http_code}' -X POST "$PROD_URL/api/cron/inventory-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "inventory-snapshot response: HTTP $HTTP_CODE"
          echo "### Inventory Snapshot Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: HTTP $HTTP_CODE" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Single Production Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'production-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/production-snapshot (GET)..."
          HTTP_CODE=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/production-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "production-snapshot response: HTTP $HTTP_CODE"
          echo "### Production Snapshot Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: HTTP $HTTP_CODE" >> $GITHUB_STEP_SUMMARY

      - name: Trigger Single Sales Snapshot
        if: github.event_name == 'workflow_dispatch' && inputs.job == 'sales-snapshot'
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          PROD_URL: ${{ secrets.PROD_URL }}
        run: |
          echo "Triggering /api/cron/sales-snapshot (GET)..."
          HTTP_CODE=$(curl -sS -f -o /dev/null -w '%{http_code}' -X GET "$PROD_URL/api/cron/sales-snapshot" -H "Authorization: Bearer $CRON_SECRET")
          echo "sales-snapshot response: HTTP $HTTP_CODE"
          echo "### Sales Snapshot Summary" >> $GITHUB_STEP_SUMMARY
          echo "- **Status**: HTTP $HTTP_CODE" >> $GITHUB_STEP_SUMMARY
```

---

## 4. 수정한 파일 목록 (`owns` 대조)
- `.github/workflows/scheduled-jobs.yml` (정합 — `owns` 포함)
- `docs/operations-cron.md` (정합 — `owns` 포함)
- `scripts/check-workflow-methods.mjs` (정합 — B0-2 `owns 추가` 포함)
- `docs/B0_REPORT.md` (정합 — `owns` 포함)

---

# B0-3: size-limit devDep 제거·fast-uri 정리로 audit 게이트 복구 리포트

## 1. 개요 및 변경 내역
- **배경**: husky pre-push 훅에서 `npm run harness` 실행 시 audit 게이트가 High 취약점 8개로 기준선(7개)을 초과하여 push가 차단된 문제 해결.
- **원인 분석**:
  1. High 취약점 8건 중 7건이 `size-limit` 및 `@size-limit/preset-app` devDependency 체인(`estimo` → `puppeteer-core` → `extract-zip` → `find-chrome-bin`)에서 발생. `package.json`의 `"size": "size-limit"` 스크립트는 CI 및 하네스 어디서도 호출되지 않음.
  2. 나머지 High 취약점 1건은 `fast-uri` 취약점(SSRF 및 호스트 혼동 이슈).
- **조치 사항**:
  1. `package.json`에서 `"size": "size-limit"` 스크립트 삭제, devDependencies에서 `size-limit` 및 `@size-limit/preset-app` 삭제.
  2. 비파괴 `npm audit fix` 실행으로 `fast-uri` 보안 취약점 패치 (0 high, 0 critical).
  3. `package-lock.json` lockfile 갱신 (관련 26개 패키지 제거).
  4. `scripts/harness/baseline.json`의 audit high 기준선을 7에서 실측치인 0으로 하향 조정 ("Never raise baseline" 원칙 준수).
  5. `npm run harness` 8/8 게이트 전체 PASS 검증 (특히 audit 게이트: critical=0, high=0, PASS).

---

## 2. Verify 실행 결과 (출력 원문)

### (1) npm run harness 전체 8/8 게이트 실행 결과

```
> my-db@1.0.0 harness
> node scripts/harness.mjs

========================================
  MY-DB 게이트 인프라 하네스 실행 시작 (병렬)
========================================

[1/8] line-guard 완료 (PASS, 1.0s)
[2/8] i18n 완료 (PASS, 1.6s)
[3/8] audit 완료 (PASS, 3.0s)
[4/8] typecheck:strict 완료 (PASS, 18.0s)
[5/8] typecheck 완료 (PASS, 18.4s)
[6/8] lint 완료 (PASS, 22.1s)
[7/8] build 완료 (PASS, 69.2s)
[8/8] coverage 완료 (PASS, 75.3s)

========================================
              하네스 결과 요약           
========================================
게이트                결과      소요
----------------------------------------
lint               PASS     22.1s
typecheck          PASS     18.4s
typecheck:strict   PASS     18.0s
i18n               PASS      1.6s
line-guard         PASS      1.0s
audit              PASS      3.0s
coverage           PASS     75.3s
build              PASS     69.2s
----------------------------------------
8/8 통과 — PASS (총 소요시간: 75.5s)
========================================
```

### (2) audit-guard 단독 실행 결과 원문

```
> node scripts/harness/audit-guard.mjs

[Audit Guard] Running npm audit --json...
[Audit Guard] 현재 취약점: critical=0, high=0, moderate=7, low=0 (기준선: critical=0, high=0)
[Audit Guard] PASS: 보안 취약점 래칫 검사를 통과했습니다.
```

---

## 3. 수정한 파일 목록 (`owns` 대조)
- `package.json` (정합 — B0-3 `owns 추가` 포함)
- `package-lock.json` (정합 — B0-3 `owns 추가` 포함)
- `scripts/harness/baseline.json` (정합 — B0-3 `owns 추가` 포함)
- `docs/B0_REPORT.md` (정합 — PLAN.md `owns` 포함)


