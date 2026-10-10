# REPORT E-9s: EDI 문서 서버 정리

## 1. 수행 결과
- **outboundSend.ts GIVE_UP 결함 수정**: `attempts >= 10` 시 트랜잭션 콜백 내에서 `throw`하지 않고 `{ giveUp: true }`를 반환하여 `docRef`(GIVE_UP) 및 `shipmentRef`(edi_856.status: GIVE_UP) 쓰기를 정상 커밋한 뒤, 트랜잭션 밖에서 409 GIVE_UP을 throw하도록 수정. 이미 `GIVE_UP`인 문서는 쓰기 0으로 409 GIVE_UP 즉시 반환.
- **ediDocumentProjection.ts 분리 및 투영 필드 확장**: `projectEdiDocument`를 신규 모듈로 분리하여 `ediDocumentService.ts` 200줄 초과 방지(189줄). `attempts`(기본 0), `last_error_code`(코드만 노출, message 미노출), `shipment_id`, `shipment_no`, `sales_order_id`, `sent_at`, `sent_via`, `mock`(boolean), `exported_at`, `raw_purge_type` 추가. `mock_receipt`, `lease_until`, 원문, 비밀 미노출 및 undefined 0 보장.
- **ediRawService.ts raw_purge_type 기록 및 에러 응답 전달**: 수동 삭제 시 `raw_purge_type: 'MANUAL'` 기록. `downloadRaw`/`deleteRaw` 시 `RAW_PURGED` 에러 details에 `raw_purge_type`(없으면 null) 동봉.
- **신규 테스트 3종 작성**:
  - `src/services/scm/edi/outboundSend.giveup.test.ts` (GIVE_UP 커밋 보존, 재전송 0 쓰기, attempts 9 정상 진행)
  - `src/services/scm/edi/ediDocumentProjection.test.ts` (전체 투영 칸 대조, null 기본값, undefined 0, 민감 필드 미노출)
  - `src/services/scm/edi/ediRawService.purgeType.test.ts` (MANUAL 기록, RAW_PURGED details)

## 2. 투영 칸 목록 (저장 코드 위치)
| 투영 필드 | 저장 코드 위치 및 필드명 | 설명 |
| :--- | :--- | :--- |
| `doc_id` | 문서 ID (`docSnap.id`) | EDI 문서 고유 ID |
| `partner_id` | `EdiDocuments.partner_id` | 거래처 ID |
| `client_id` | `EdiDocuments.client_id` | 고객사 ID |
| `direction` | `EdiDocuments.direction` | IN / OUT |
| `doc_type` | `EdiDocuments.doc_type` | 850 / 856 |
| `status` | `EdiDocuments.status` | 문서 상태 |
| `po_number` | `EdiDocuments.po_number` | 발주번호 |
| `control_no` | `EdiDocuments.control_no` | EDI 제어번호 객체 |
| `parsed` | `EdiDocuments.parsed` | 파싱 데이터 |
| `errors` | `EdiDocuments.errors` | 파싱 오류 목록 |
| `resent_variants` | `EdiDocuments.resent_variants` | 재전송 문서 ID 목록 |
| `source` | `EdiDocuments.source` | 문서 유입 경로 |
| `branch_uid` | `EdiDocuments.branch_uid` | 지점 격리 UID |
| `raw_expires_at` | `EdiDocuments.raw_expires_at` | 원문 보관 만료 시각 |
| `raw_purged_at` | `src/services/scm/edi/ediRawService.ts:80` (`raw_purged_at: nowMs`) | 원문 삭제 시각 |
| `raw_purge_type` | `src/services/scm/edi/ediRawService.ts:81` (`raw_purge_type: 'MANUAL'`) | 원문 삭제 사유 (MANUAL / EXPIRED) |
| `created_at` | `EdiDocuments.created_at` | 생성 시각 |
| `created_by` | `EdiDocuments.created_by` | 생성자 UID |
| `updated_at` | `EdiDocuments.updated_at` | 수정 시각 |
| `reject_reason` | `src/services/scm/edi/ediDocumentService.ts:165` (`reject_reason: reason.trim()`) | 거절 사유 |
| `attempts` | `src/services/scm/edi/outboundSend.ts:111` (`attempts: nextAttempts`) | 전송 시도 횟수 |
| `last_error_code` | `src/services/scm/edi/outboundSend.ts:177` (`last_error: { code: errorCode }`) | 마지막 전송 오류 코드 |
| `shipment_id` | `src/services/scm/edi/outboundSend.ts:48` (`doc.shipment_id`) | 연결된 출하 ID |
| `shipment_no` | `EdiDocuments.shipment_no` | 출하 번호 |
| `sales_order_id` | `src/services/scm/edi/inboundConfirm.ts:160` (`sales_order_id: salesOrderId`) | 연결된 수주 ID |
| `sent_at` | `src/services/scm/edi/outboundSend.ts:166` (`sent_at: nowMs`) | 송신 성공 시각 |
| `sent_via` | `src/services/scm/edi/outboundSend.ts:166` (`sent_via: sentVia`) | 송신 방식 (SFTP / VAN_MOCK) |
| `mock` | `src/services/scm/edi/outboundSend.ts:170` (`mock: true`) | 모의 전송 플래그 (boolean) |
| `exported_at` | `src/services/scm/edi/outboundPortal.ts:85` (`exported_at: nowMs`) | 포털 다운로드 시각 |

## 3. verify 결과
- Exit code: 0
- Verify 끝 10줄:
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-9s

 Test Files  38 passed (38)
      Tests  248 passed (248)
   Start at  10:03:05
   Duration  4.22s (transform 4.66s, setup 0ms, import 34.89s, tests 3.15s, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
