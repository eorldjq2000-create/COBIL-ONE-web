# REPORT E-6b — 거래처 EDI 출하 통지(856) 전송·포털 양식

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/audit/accessLogScope.ts` (수정: DOWNLOAD_ROUTE_PATTERNS에 portal-export 1줄 추가)
- `src/services/scm/edi/outboundSend.ts` (생성: sendAsn SFTP 릴레이 호출, 1회 자동 재시도, 10회 포기, VAN 목 전송)
- `src/services/scm/edi/outboundSend.test.ts` (생성: 전송/재전송/동시성/리스/권한/보안 단위 테스트 11종)
- `src/services/scm/edi/outboundPortal.ts` (생성: exportPortal xlsx/csv 수식방어 내보내기 및 markPortalDone)
- `src/services/scm/edi/outboundPortal.test.ts` (생성: 포털 내보내기/BOM/수식방어/완료처리 단위 테스트 9종)
- `src/app/api/scm/edi/documents/[id]/send/route.ts` (생성: POST send 라우트, 권한 X, 200 응답 규격)
- `src/app/api/scm/edi/documents/[id]/portal-export/route.ts` (생성: GET portal-export 라우트, no-store, attachment)
- `src/app/api/scm/edi/documents/[id]/portal-done/route.ts` (생성: POST portal-done 라우트)
- `src/app/api/scm/edi/documents/[id]/outbound.test.ts` (생성: 라우트 통합 테스트 11종 및 §8-12 감사 다운로드 판정 검증)
- `REPORT_E-6b.md` (생성: 본 보고서)

## 2. 포털 줄 원천 (Data Source for Portal Rows)
- **원천 방식**: `EdiDocuments/{id}` 문서에 품목 라인이 별도로 중복 저장되지 않으므로, 문서에 기록된 `shipment_id`를 기반으로 `Shipments/{id}`와 `EdiPartners/{id}/ItemMap`을 조회하여 `planAsn`으로 라인/LOT을 구성함.

## 3. verify 실제 출력 및 exit code
- **Exit Code**: 0
- **verify 끝 10줄 출력**:
```text
 Test Files  47 passed (47)
      Tests  305 passed (305)
   Start at  06:22:57
   Duration  5.02s (transform 4.79s, setup 0ms, import 40.51s, tests 4.00s, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 미처리 항목
- 없음 (모든 계획 요구사항 100% 충족)

## 5. 범위 밖 발견 사항
- 없음
