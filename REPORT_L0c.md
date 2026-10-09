# REPORT L0c: LOT 추적 대사(카운터 불일치 복구)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- [x] `src/app/api/inventory/lots/reconcile/route.ts` (신규: 미리보기 GET(V), 복구 POST(M), zod strict)
- [x] `src/app/api/inventory/lots/reconcile/route.test.ts` (신규: V 권한 200/403, W 권한 403, 타사 404, unknown key 400)
- [x] `src/services/inventory/lotReconcile.ts` (신규: previewReconcile, commitReconcile 한 트랜잭션, 멱등키 보장, 감사로그 연동)
- [x] `src/services/inventory/lotReconcile.test.ts` (신규: sigma 경계, 1001건 400, 성공 플래그/이동/감사, 실패 409 쓰기0, 멱등키, dryrun exit 2)
- [x] `src/app/api/cron/lot-reconcile-scan/route.ts` (신규: 크론 인증, 전수 스캔, markLotMismatchInTx 호출, 결과 반환)
- [x] `src/app/api/cron/lot-reconcile-scan/route.test.ts` (신규: 크론 인증 401, 일치 0회, 불일치 1회/중복 0회, 응답 수치)
- [x] `src/app/api/cron/minutely-dispatcher/route.ts` (수정: N6 하루 1회 lot-reconcile-scan 등록)
- [x] `scripts/lot-reconcile-dryrun.mjs` (신규: 읽기 전용, 쓰기 문자열 0건, 미인증 시 exit 2)
- [x] `src/lib/cronAuth.wiring.test.ts` (수정: attempt 2 크론 라우트 수 18→19개 갱신)
- [x] `REPORT_L0c.md` (보고서)

## 2. N6 등록 위치
- 파일: `src/app/api/cron/minutely-dispatcher/route.ts`
- 위치: `if (kstHour >= 9)` 블록 내부 (line 128~141)
- 내용: `AdminMetrics/lot_reconcile_scan`의 `run_date` 확인 후 하루 1회 `lotReconcileScan(request)` 호출 및 실패 시 독립 try-catch로 계속 진행.

## 3. 알림 경로 확인
- 대표·관리자 알림 경로: 기존 알림 경로 없음 (규칙에 따라 임의 생성하지 않고 스캔 시 로그 출력 및 불일치 플래그 기록만 수행).

## 4. verify 실행 결과 (exit 0)
```text
OK
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l0c


 Test Files  69 passed (69)
      Tests  402 passed (402)
   Start at  01:52:43
   Duration  6.79s (transform 6.30s, setup 0ms, import 53.79s, tests 4.10s, environment 13ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 미처리 항목 및 특이사항
- 미처리 항목: 없음 (전체 완료)
- push 및 배포: PLAN.md 지침에 따라 push/배포 미실행 (로컬 커밋 완료)
