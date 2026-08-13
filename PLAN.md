# EDI856 SFTP — 수동모드 완성 + 관리자 토글로 자동전환

## Context
"EDI 856 받기" 버튼(`src/components/sales/frames/SalesShipmentFrame.tsx:152-167`)이 실제 ASN 생성기(`src/lib/scm/edi856.ts`의 `generateEdi856AsnText`)도, 서버 라우트(`src/app/api/scm/edi856/sftp/route.ts`)도 안 쓰고 자기 안에서 하드코딩된 텍스트(날짜 `20260805` 리터럴 포함, 품목 정보 없음)를 만들어 다운로드합니다. 서버 라우트 자체도 SFTP 연결이 주석 처리된 가짜 스텁이고 인증도 없습니다.

**사장님 결정**: "배송/출하 정보를 거래처에 사전 통지하는 문서"(ASN) 맞음. 지금 거래처 SFTP 서버가 없으니 우선 수동모드(파일 다운로드)로 완성하고, 관리자가 나중에 SFTP 정보를 입력하면 자동 전송으로 전환. 택배추적 기능(`src/app/api/external-apis/tracking/route.ts`, `system_config/global_apis` 문서의 `tracking_enabled` 토글)과 동일한 패턴을 따릅니다.

## 목표

### 1. `src/app/api/scm/edi856/sftp/route.ts` — 재작성
- **인증 추가**: `verifyUser(req)`로 인증하세요. `company_code`는 인증 결과에서 가져오세요(요청 바디의 값 신뢰 금지).
- **요청 형식 변경**: 클라이언트가 `header`/`items`를 직접 만들어 보내지 말고, `{ orderId }`만 보내게 하세요. 서버가 `Companies/{company_code}/SalesOrders/{orderId}` 문서와 그 하위 `Items` 서브컬렉션(`useSalesOrders.ts:166` 참고 — 이미 이 경로로 품목을 조회하는 코드가 있습니다)을 직접 조회해서 `Edi856AsnHeader`/`Edi856AsnItem[]`를 구성하세요. 날짜는 실제 출하일자(`ship_date`)를 쓰세요, 하드코딩 금지.
- **관리자 토글 확인**: `system_config/global_apis` 문서(택배추적 기능과 동일한 위치)에서 `edi856_sftp_enabled`, `edi856_sftp_host`, `edi856_sftp_port`, `edi856_sftp_username`, `edi856_sftp_password_encrypted`(또는 기존 코드베이스에 이미 있는 암호화 방식을 재사용) 필드를 읽으세요.
  - `edi856_sftp_enabled`가 false/미설정이면: `generateEdi856AsnText()`로 ASN 텍스트만 생성해서 `{ success: true, mode: 'manual', ediText }`로 응답하세요(실제 SFTP 시도 안 함).
  - `edi856_sftp_enabled`가 true면: `ssh2-sftp-client` 패키지(`npm install ssh2-sftp-client @types/ssh2-sftp-client` 필요, package.json에 추가)로 실제 연결해서 생성된 ASN 텍스트를 원격 서버에 업로드하세요. 성공 시 `{ success: true, mode: 'auto', ediText }`, 실패 시 기존의 3회 재시도 로직은 유지하되 이번엔 진짜로 연결을 시도하게 만드세요(주석 처리된 `sftpClient.connect(...)` 부분을 실제 코드로 교체).

### 2. `src/components/sales/frames/SalesShipmentFrame.tsx` — 버튼 수정
"EDI 856 받기" 버튼의 `onClick`에서 하드코딩된 텍스트 생성 로직을 전부 제거하고, `useApiClient()`(`apiFetch`)로 `POST /api/scm/edi856/sftp` `{ orderId: order.id }` 호출로 교체하세요.
- 응답의 `mode === 'manual'`이면: 응답으로 받은 `ediText`를 그대로 `Blob` 다운로드(기존 다운로드 코드 재사용 가능)하고 "ASN 파일이 다운로드되었습니다" 토스트.
- `mode === 'auto'`이면: "거래처 SFTP로 자동 전송되었습니다" 토스트(다운로드는 생략하거나, 참고용으로 같이 다운로드해도 됩니다 — 판단해서 구현).
- 실패 시 에러 토스트.

### 3. COBIL-admin 관리자 토글 UI (별도 워크스페이스)
이건 이번 배치 범위 밖입니다 — MY-DB에서 읽기만 구현하고, 실제로 `system_config/global_apis`에 `edi856_sftp_*` 필드를 입력하는 관리자 화면은 COBIL-admin-main 쪽에 별도로 만들어야 합니다(택배추적 토글이 이미 COBIL-admin에 있다면 그 옆에 같은 패턴으로 추가하는 게 자연스럽습니다 — 이 배치에서는 손대지 마세요, 다음에 별도로 진행합니다).

## 하지 말 것
- `system_config/global_apis`의 기존 필드(`tracking_enabled` 등 택배추적 관련)는 건드리지 마세요 — 새 `edi856_*` 필드만 추가합니다.
- COBIL-admin-main 워크스페이스는 건드리지 마세요(3번 항목 참고).
- 오늘 다른 배치는 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. `edi856_sftp_enabled`가 false/미설정일 때 실제 정확한 ASN 텍스트(하드코딩 없이 실제 주문/품목/날짜 반영)가 생성되는지, SFTP 연결 시도를 안 하는지 코드로 확인.
4. `edi856_sftp_enabled`가 true일 때 실제 `ssh2-sftp-client`로 연결을 시도하는지 확인.
5. 인증 없이 호출하면 401이 나는지 확인.
6. 결과 보고.
