# REPORT_EDI-1: EDI 연동센터 상태를 실제 설정대로 표시 + VAN 전송 가짜(MOCK) 차단

## 1. 수정 및 생성 파일 (OWNS 대조)

### OWNS 대상 파일
- `src/lib/integrations/integrationStatus.ts`: (수정, 169줄, BOM 없음)
  - `BuildIntegrationRowsInput`에 `ediRelayEnabled?: boolean; ediSftpPartners?: number;` 추가
  - `ediRow` 헬퍼 함수 추가 (스위치 꺼짐 -> `MANUAL` `'포털 양식'`, 스위치 켜짐 & 거래처 >= 1 -> `CONNECTED` `'중계 서버 자동 전송'`, 스위치 켜짐 & 0 -> `NOT_CONNECTED` `'거래처 등록 필요'`)
  - `TI-3`의 `taxInvoiceProvider` 변경사항 완벽 보존
- `src/lib/integrations/integrationStatus.test.ts`: (수정, 113줄, BOM 없음)
  - EDI 상태 3갈래 분기 검증 단위 테스트 추가
- `src/app/api/settings/integrations/route.ts`: (수정, 169줄, BOM 없음)
  - `system_config/global_apis`의 `edi_relay_enabled` 조회
  - `Companies/${cc}/EdiPartners`에서 활성 SFTP 파트너 수(`transport === 'SFTP' && !archived_at && status !== 'PAUSED'`) 집계
  - `buildIntegrationRows`에 `ediRelayEnabled`, `ediSftpPartners` 전달
  - `TI-3`의 `taxInvoiceProvider` 변경사항 완벽 보존
- `src/app/api/settings/integrations/route.test.ts`: (수정, 187줄, BOM 없음)
  - EDI 중계 활성 & SFTP 파트너 수에 따른 `CONNECTED` / `NOT_CONNECTED` 라우트 통합 테스트 추가
- `src/services/scm/edi/outboundSend.ts`: (수정, 193줄, BOM 없음)
  - `isProductionServer(env)` 헬퍼 구현 및 export (`VERCEL_ENV === 'production'` 또는 fallback `NODE_ENV === 'production'`)
  - `SendAsnDeps`에 `env?: Record<string, string | undefined>` 추가
  - `sendAsn` 실행 시 `partner.transport === 'VAN'`이고 운영 환경(`isProductionServer`)이면 409 `VAN_NOT_AVAILABLE` 에러 발생 (문서 상태 변경/시도횟수 증가 0회)
  - 비운영/테스트 환경에서는 기존 `VAN_MOCK` 전송 동작 유지
- `src/services/scm/edi/outboundSend.van.test.ts`: (신규 생성, 161줄, BOM 없음)
  - `isProductionServer` 환경 변수 판정 단위 테스트
  - 운영 환경(`VERCEL_ENV=production`)에서 VAN 전송 409 `VAN_NOT_AVAILABLE` 거부 및 DB 쓰기 0회 검증
  - 비운영 환경(`development`, `preview`)에서 VAN_MOCK 정상 전송 및 `SENT`, `mock: true`, `mock_receipt` 생성 검증
- `src/components/settings/tabs/IntegrationCenterCard.tsx`: (수정, 173줄, BOM 없음)
  - `getIntegrationDetail`에 `'중계 서버 자동 전송'`, `'거래처 등록 필요'` 번역 매핑 추가
  - `TI-3` 전자세금계산서 상태 및 `CarrierContractCard` 보존
- `REPORT_EDI-1.md`: (본 리포트)

## 2. 검증 (Targeted Vitest) 실행 결과 및 Exit Code

### 실행 명령
```powershell
npx.cmd vitest run src/lib/integrations src/app/api/settings/integrations src/services/scm/edi
```

### 실행 출력 요약
```text
Test Files  33 passed (33)
Tests       224 passed (224)
Duration    3.78s
Exit Code   0
```

모든 테스트(33개 파일, 224개 테스트 케이스)가 100% 통과하였습니다.

## 3. 미수행 및 미결 항목 (Open / Unperformed)
- 없음 (지정된 작업 일체 완료).

## 4. 발견 사항 및 OWNS 범위 밖 항목
- `src/components/SCM/edi/ediOutbound.logic.ts`:
  - `OUTBOUND_MESSAGES` 테이블에 `VAN_NOT_AVAILABLE` 에러 코드가 추가될 수 있습니다.
  - 현재 파일이 OWNS 범위 밖이므로 직접 수정하지 않았습니다. 오케스트레이터가 필요 시 매핑을 추가할 수 있습니다:
    `VAN_NOT_AVAILABLE: 'VAN 연동 준비 중 — 포털 양식으로 내보내 주세요'`

## 5. `src/locales/ko.json` 등록 필요 한국어 번역 키 목록
STRICT OWNS 규칙에 따라 `ko.json`을 직접 수정하지 않고 아래 키들을 리포트합니다:
```json
{
  "중계 서버 자동 전송": "중계 서버 자동 전송",
  "거래처 등록 필요": "거래처 등록 필요",
  "VAN 연동 준비 중 — 포털 양식으로 내보내 주세요": "VAN 연동 준비 중 — 포털 양식으로 내보내 주세요"
}
```
