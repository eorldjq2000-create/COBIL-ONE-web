---
intent: "PGR33-QU6 — 조사 보고서(ag-inv-qu/REPORT_AG-INV-QU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/certifications/CertificationView.tsx"
  - "src/components/certifications/CertificationModal.tsx"
  - "src/components/certifications/CertificationDetailModal.tsx"
  - "src/components/qms/instruments/QmsInstrumentsTab.tsx"
  - "src/components/qms/instruments/QmsCalibrationHistory.tsx"
  - "src/components/certifications/__tests__/certifications.ui.test.tsx"
  - "tests/pg/w4_certifications_calibrations.test.ts"
  - "REPORT_PGR33-QU6.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 6: Q-U6 — 품질 인증 대장 및 계측기 교정 이력 화면 연결
- **intent**: 품질 인증서 대장과 계측기 마스터 및 교정 이력 관리 화면의 잔여 연동을 확정하고 UI 검증 완성
- **owns**:
  - `src/components/certifications/CertificationView.tsx`
  - `src/components/certifications/CertificationModal.tsx`
  - `src/components/certifications/CertificationDetailModal.tsx`
  - `src/components/qms/instruments/QmsInstrumentsTab.tsx`
  - `src/components/qms/instruments/QmsCalibrationHistory.tsx`
  - `src/components/certifications/__tests__/certifications.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_certifications_calibrations.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load certificates and calibrations from v2 resources and register new record`
  - 단언:
    - `expect(certListRes.status).toBe(200)` (GET `/api/v2/r/quality-certificates`)
    - `expect(createCertRes.status).toBe(201)` (POST `/api/v2/r/quality-certificates`)
    - `expect(equipRes.status).toBe(200)` (GET `/api/v2/r/equipment`)
    - `expect(calibRes.status).toBe(200)` (GET `/api/v2/r/calibrations`)
    - `expect(createCalibRes.status).toBe(201)` (POST `/api/v2/r/calibrations`)
- **서버가 "없음"이라 막히는 항목**:
  - 인증 기한 알림 배치 스캔 기능은 v2 알림 서비스 연동 시까지 안전하게 안내 문구 유지.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/qc/certifications` | `src/components/certifications/CertificationView.tsx` | v2 헬퍼 · `v2List('quality-certificates', {})` (`src/components/certifications/CertificationView.tsx:27`) | 범용: `/api/v2/r/quality-certificates` (`src/app/api/v2/r/[resource]/route.ts:11`) | ① 삭제: `v2Mutate('/api/v2/r/quality-certificates/' + id, { method: 'DELETE' })` (`:66`)<br>② 기한 알림 스캔: `handleScanReminders` (`:73`) → 알림 v2 미연동 안내 토스트 표출 (옛 `POST /api/qms/certifications/reminders` 부재, **없음**) | **완료 (v2 단독, 알림스캔 준비중)** |
  | `[lang]/production/qc/certifications` | `src/components/certifications/CertificationModal.tsx` | Props 전달 (`initialData`) | 범용: `/api/v2/r/quality-certificates` | ① 등록: `POST /api/v2/r/quality-certificates` (`src/components/certifications/CertificationModal.tsx:73`)<br>② 수정: `PATCH /api/v2/r/quality-certificates/[id]` (`:61`) | **완료 (v2 단독)** |
  | `[lang]/production/qc/certifications` | `src/components/certifications/CertificationDetailModal.tsx` | v2 호출 · `v2Fetch('/api/v2/r/quality-certificates/' + cert.id)` (`src/components/certifications/CertificationDetailModal.tsx:35`) | 범용: `/api/v2/r/quality-certificates/[id]` | 상태 전이 `PATCH /api/v2/r/quality-certificates/[id]` (`:57`) | **완료 (v2 단독)** |
  | `[lang]/production/qc` | `src/components/qms/instruments/QmsInstrumentsTab.tsx` | v2 호출 · `v2List('equipment', {})` (`src/components/qms/instruments/QmsInstrumentsTab.tsx:29`) | 범용: `/api/v2/r/equipment` | 쓰기 없음 (계측기 목록 조회) | **완료 (v2 단독)** |
  | `[lang]/production/qc` | `src/components/qms/instruments/QmsCalibrationHistory.tsx` | v2 호출 · `v2List('calibrations', {})` (`src/components/qms/instruments/QmsCalibrationHistory.tsx:41`) | 범용: `/api/v2/r/calibrations` | 교정 등록 `POST /api/v2/r/calibrations` (`:62`) | **완료 (v2 단독)** |
