# REPORT: SEC-3 배송 증빙 저장 부품

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/dispatch/proofStorage.ts` (신규, 188줄, <= 200줄)
- `src/lib/dispatch/proofStorage.test.ts` (신규, 169줄, <= 200줄)
- `src/lib/dispatch/stripJpegExif.ts` (신규, 99줄, <= 200줄)
- `src/lib/dispatch/stripJpegExif.test.ts` (신규, 74줄, <= 200줄)
- `REPORT_SEC-3.md` (신규)

## 2. 항목별 구현 및 검증 결과

### 1) `stripJpegExif.ts`
- **JPEG 마커 순회 및 APP1(Exif/XMP) 제거**:
  - SOI (`0xFF, 0xD8`) 확인, SOS (`0xFF, 0xDA`) 직전까지 마커를 훑으며 APP1 (`0xFF, 0xE1`) 세그먼트만 외과적으로 제외하고 나머지 모든 바이트(APP0, DQT, DHT, SOS 및 스캔 데이터)는 완벽하게 원형 보존.
  - PNG 시그니처(`0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A`) 감지 시 `NOT_JPEG` throw.
  - `isPng(buf)` export 지원 (서명 파일 검증용).
  - 잘못된 세그먼트 길이(버퍼 초과, 길이 < 2, 비마커 바이트) 감지 시 `MALFORMED_JPEG` throw.

### 2) `proofStorage.ts`
- **최소 인터페이스 주입 설계**:
  - `ProofBucket`, `ProofFile` 최소 인터페이스 정의로 Storage SDK 직접 import 차단 (0 의존성).
- **경로 생성 (`buildProofPaths`)**:
  - 세그먼트(`cc`, `sheetId`, `shipmentId`, `clientReqId`)에 `^[A-Za-z0-9_-]{1,64}$` 정규식 강제 (`/`, `..`, 빈 문자열, 65자, 한글 등 주입 시 `ProofPathError` throw).
  - SHA-256 앞 16자를 소문자로 절삭하여 `companies/{cc}/delivery-proofs/{sheetId}/{shipmentId}/{clientReqId}-{sha 앞 16자}.jpg|.png` 생성.
- **회사 격리 검사 (`assertProofPath`)**:
  - `companies/{cc}/delivery-proofs/` 로 시작하지 않거나 `..`, `//` 포함 시 `ProofPathError('PROOF_PATH_MISMATCH')` throw.
  - 회사 접두어 경계(`cc='A'` vs `companies/AB/`) 검사 방어.
- **예약 판정 (`evaluateProofReservation`)**:
  - 신규(`NEW`), 동일 요청·동일 해시(`SAME`), 동일 요청·다른 해시(`CONFLICT`) 3분기 정확 판정.
- **생성 전용 업로드 (`uploadProofFiles`)**:
  - `ifGenerationMatch: 0` 설정으로 덮어쓰기 방지.
  - `412` 충돌 시 `getMetadata()`로 기존 `metadata.sha256` 대조:
    - 동일 시 이미 앞선 시도가 업로드한 것으로 보고 `created`에 넣지 않고 통과.
    - 상이 시 `ProofObjectConflictError('PROOF_OBJECT_CONFLICT')` throw.
  - 업로드 도중 오류 발생 시 이번 시도에서 생성된 파일(`created`)만 조건부 삭제(`cleanupCreated`) 후 원래 에러 throw.
- **실패 정리 (`cleanupCreated`)**:
  - 이번 시도에서 생성된 generation만 `ifGenerationMatch: gen`으로 삭제하여 다른 요청/정상 증빙 파일 삭제 0회 보장.
  - 삭제 실패 시 예외를 throw하지 않고 `failures` 목록으로 수집하여 원래 에러 은폐 방지.

### 3) 단위 시험 검증 (`vitest`)
- `stripJpegExif.test.ts`: 10개 테스트 전체 통과 (GPS Exif 제거, 복수 APP1 제거, 미포함 JPEG 보존, PNG 위장 차단 등)
- `proofStorage.test.ts`: 12개 테스트 전체 통과 (ifGenerationMatch:0 단언, 412 동일/상이 분기, 부분 실패 시 해당 파일만 정리, 대칭 정리, 다른 경로 삭제 0회 등)
- `src/lib/dispatch/` 전체 6개 파일 66개 테스트 전체 통과.

### 4) 거버넌스 래칫 및 규칙 검증
- **200줄 래칫 (`line-guard.mjs`)**: 기준선 28개 유지 통과.
- **에러 누출 래칫 (`error-leak-guard.mjs`)**: 기준선 94개 유지 통과.
- **타입 검사 (`tsc --noEmit`)**: 에러 0건 통과.
- **린트 검사 (`eslint --max-warnings 0`)**: 경고 0건 통과.
- **금지 토큰 검사**: `@google-cloud`, `firebase`, `process.env`, `Date.now()`, `typeof ... === 'function'` 0건 검출 통과.
- **BOM 검사**: 모든 신규 파일 UTF-8 without BOM 준수.

## 3. verify 명령 실행 결과 (끝 10줄)

```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-3

 Test Files  6 passed (6)
      Tests  66 passed (66)
   Start at  21:18:14
   Duration  355ms (transform 228ms, setup 0ms, import 417ms, tests 66ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
Exit code: 0

## 4. 범위 밖 발견 사항
- `src/lib/dispatch/` 기존 SEC-1a 파일들(`dispatchPolicy.ts`, `driverCookies.ts`, `driverLinkExpiry.ts`, `driverLinkToken.ts`, `driverOtp.ts`)은 계약에 따라 일체 수정하지 않고 원형을 보존함.
