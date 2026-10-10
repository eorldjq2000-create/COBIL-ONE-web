# REPORT_E-7

## 1. 수정한 파일 목록 (`owns` 대조)
모든 수정 및 신규 파일은 PLAN.md의 `owns` 범위 내에 정확히 포함됩니다:
- `firestore.indexes.json` (수정: 컬렉션 그룹 인덱스 4개 + fieldOverrides 1개 추가)
- `src/lib/scm/edi/ediRetention.ts` (신규: EDI 원문 보관 일수 상수 및 env 정규화 함수)
- `src/lib/scm/edi/ediRetention.test.ts` (신규: 보관 일수 파싱/경계값 단위 시험)
- `src/app/api/scm/edi/inbound/route.ts` (수정: resolveRawRetentionDays 연동)
- `src/app/api/scm/edi/outbound/route.ts` (수정: resolveRawRetentionDays 연동)
- `src/services/scm/edi/inboundService.ts` (수정: EDI_RAW_RETENTION_DAYS 상수 기본값 적용)
- `src/services/scm/edi/outboundService.ts` (수정: EDI_RAW_RETENTION_DAYS 상수 기본값 적용)
- `src/services/scm/edi/sweep/ediSweepShared.ts` (신규: 크론 상수, 타입, companyCodeOf 헬퍼)
- `src/services/scm/edi/sweep/ediLeaseSweep.ts` (신규: SENDING 리스 만료 문서 FAILED 전환 크론 로직)
- `src/services/scm/edi/sweep/ediLeaseSweep.test.ts` (신규: 리스 만료 및 경합/출하연동 단위 시험)
- `src/services/scm/edi/sweep/ediRawExpirySweep.ts` (신규: 보관 만료 원문 Payload/raw 삭제 크론 로직)
- `src/services/scm/edi/sweep/ediRawExpirySweep.test.ts` (신규: 원문 만료 삭제 및 투영 검증 단위 시험)
- `src/services/scm/edi/sweep/testing/sweepFakeDb.ts` (신규: 112줄, 120줄 이내 엄격 tx 시험용 가짜 DB)
- `src/app/api/cron/edi-sweep/route.ts` (신규: /api/cron/edi-sweep GET/POST 독립 2단계 크론 라우트)
- `src/app/api/cron/edi-sweep/route.test.ts` (신규: 크론 인증 실패 401 및 단계별 오류 격리 시험)
- `src/app/api/cron/minutely-dispatcher/route.ts` (수정: 6단계 ediSweep 디스패처 호출 블록 연결)
- `src/app/api/cron/minutely-dispatcher/route.ediSweep.test.ts` (신규: 디스패처 ediSweep 연동 및 격리 시험)
- `src/lib/cronAuth.wiring.test.ts` (수정: 크론 폴더 개수 20 -> 21 갱신)
- `src/components/SCM/edi/ediOutbound.logic.ts` (수정: 클로드 검수 결정 #4 LEASE_EXPIRED 한국어 메시지 추가)
- `src/components/SCM/edi/ediOutbound.leaseExpired.test.ts` (신규: 클로드 검수 결정 #4 LEASE_EXPIRED 매핑 시험)
- `REPORT_E-7.md` (신규: 본 보고서)

## 2. 항목별 결과
1. **ediRetention.ts**: `EDI_RAW_RETENTION_DAYS`(1825), `EDI_RAW_RETENTION_MAX_DAYS`(3650), `resolveRawRetentionDays` 구현 완료. undefined, 공백, 비정상 문자열, 0, 음수, 소수, 3650 초과 시 1825 안전 복귀 검증 완료.
2. **기존 4파일 1825 리터럴/파싱 정리**: inbound/outbound 라우트 및 서비스 4개 파일에서 하드코딩된 리터럴 제거 및 정규화 함수/상수 연결 완료.
3. **ediSweepShared.ts**: `EDI_SWEEP_ACTOR`('system:edi-sweep'), 예산 상수(8000ms), 배치 크기 상수, `companyCodeOf` 헬퍼 구현 완료.
4. **ediLeaseSweep.ts**: 컬렉션 그룹 `EdiDocuments` 쿼리 후 SENDING 및 lease_until 초과 문서를 트랜잭션에서 원자적으로 FAILED/LEASE_EXPIRED 처리하고 출하 `edi_856.status` 동기화 완료.
5. **ediRawExpirySweep.ts**: raw_expires_at 초과 문서를 트랜잭션에서 조회하여 `Payload/raw` 문서를 삭제하고 메타 필드는 보존한 채 `raw_purge_type: 'EXPIRED'` 갱신 완료. `projectEdiDocument` 투영 일치 확인.
6. **F7 자동 가져오기**: 클로드 검수 결정 #2에 따라 F7 서비스 부재로 E-7f로 분리되어 본 계약에서 정상 제외.
7. **edi-sweep/route.ts**: `isAuthorizedCron` 401 차단, 리스 만료 정리(8초) -> 원문 만료 삭제(8초) 순서 실행, 단계별 try/catch 예외 격리 및 오류 원문 은폐 완료.
8. **minutely-dispatcher 연결**: 6단계 `ediSweep` 호출 블록 추가 및 결과 로깅/500 격리 처리. `cronAuth.wiring.test.ts` 라우트 폴더 수 단언 20 -> 21 갱신.
9. **firestore.indexes.json**:
   - `indexes`: 69개 -> 73개 (+4개)
     - EdiDocuments COLLECTION_GROUP (status ASC, lease_until ASC)
     - EdiPartners COLLECTION_GROUP (setup_fee.state ASC, status ASC)
     - EdiPartners COLLECTION_GROUP (status ASC, transport ASC, last_fetch.at ASC)
     - EdiPartners COLLECTION_GROUP (status ASC, transport ASC)
   - `fieldOverrides`: 9개 -> 10개 (+1개)
     - EdiDocuments `raw_expires_at` COLLECTION_GROUP ASCENDING 오버라이드
   - sha256: `54cbb69f826a361b1513e11d9ee8b006d3f711c2e7820fd5f187ae791eab6a28`
   - BOM 없음, CRLF 줄바꿈 및 2칸 들여쓰기 보존 확인 완료.
10. **sweepFakeDb.ts**: 112줄 (120줄 이내 계약 준수), strictTx 기반 읽기 전 쓰기 차단, collectionGroup 및 runTransaction 원자적 업데이트 지원.
11. **화면 문구 대응 (클로드 검수 결정 #4)**: `OUTBOUND_MESSAGES.LEASE_EXPIRED` 문구 매핑 및 신규 전용 시험 `ediOutbound.leaseExpired.test.ts` 통과.

## 3. cronAuth.wiring 폴더 수 숫자
- 20 -> 21 ("크론 라우트 폴더는 정확히 21개여야 한다", `toHaveLength(21)`)

## 4. verify 실행 결과 (exit code 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-7


 Test Files  83 passed (83)
      Tests  470 passed (470)
   Start at  14:40:20
   Duration  11.99s (transform 7.00s, setup 0ms, import 83.52s, tests 4.19s, environment 15ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
idx OK
```
- exit code: 0

## 5. 못 한 항목
- 없음 (0건)

## 6. 범위 밖이라 안 고친 발견 사항
- F7 SFTP 자동 가져오기 서비스(`inboundFetch.ts`): 클로드 검수 결정 #2에 따라 릴레이(E-3) 배포 이후 E-7f에서 구현 예정이므로 본 계약에서는 제외함.
- 관리자 앱(COBIL-admin) 인덱스 동기화: 클로드 검수 결정 #5에 따라 별도 계약(A-E7)에서 동일한 날짜에 바이트 복사로 진행 예정이며, A-E7 완료 전까지 MY-DB 원격 push는 진행하지 않음.
