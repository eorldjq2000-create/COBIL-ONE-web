# PROGRESS_INTEG1 — 연동센터 (상태 보기 전용) 구현 보고서

## 1. 판정 근거 파일:줄
- 택배 조회: `src/app/api/external-apis/tracking/route.ts:108-112` (`global_apis` 의 `tracking_enabled` 및 `tracking_api_key`)
- DHL / FedEx: `src/lib/scm/carriers/config.ts:63-68` (`Companies/{cc}/Settings/APIs` 의 `carrier_apis.{dhl|fedex}.api_key`)
- CODEF 카드: `src/lib/codef/codefConfig.ts:104` (`isCodefCardEnabledFor`) & `src/lib/codef/codefConnectionStore.ts:80` (`getConnectionDoc` 의 `connected_id_enc`)
- 전자세금계산서: `src/app/api/finance/vat/route.ts:18` (`Companies/{cc}/Settings/VatApiConfig` `provider`) -> 세금계산서는 항상 MANUAL 판정
- 일일 백업: `src/app/api/cron/firestore-backup/route.ts:42` (`process.env.FIRESTORE_BACKUP_BUCKET`)

## 2. verify 검증 실행 결과 (끝 10줄)
```
PASS view-inline guard: 0 violations found
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-integ

 Test Files  11 passed (11)
      Tests  52 passed (52)
   Start at  23:30:45
   Duration  1.17s (transform 409ms, setup 0ms, import 1.50s, tests 146ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
✅ [i18n-checker] All i18n checks passed cleanly!
```
