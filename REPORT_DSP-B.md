# REPORT: DSP-B 배차 보드·배차표·배송지·인덱스

## 1. 수정 파일 목록 (owns 대조)
- `src/app/api/logistics/dispatch/route.ts` (신규, 39줄)
- `src/app/api/logistics/dispatch/sheets/route.ts` (신규, 34줄)
- `src/app/api/logistics/dispatch/sheets/[id]/route.ts` (신규, 80줄)
- `src/services/logistics/dispatchBoard.ts` (신규, 150줄)
- `src/services/logistics/dispatchSheets.ts` (신규, 169줄)
- `src/services/logistics/dispatchSheets.test.ts` (신규, 152줄)
- `src/services/logistics/dispatchBoard.test.ts` (신규, 192줄)
- `src/lib/dispatch/dispatchPlan.logic.ts` (신규, 167줄)
- `src/lib/dispatch/dispatchPlan.logic.test.ts` (신규, 120줄)
- `src/lib/dispatch/geocode.ts` (신규, 70줄)
- `src/lib/dispatch/geocode.test.ts` (신규, 97줄)
- `firestore.indexes.json` (수정: Shipments 복합 인덱스 + AccessLogOutbox 단일 필드 override 추가)
- `REPORT_DSP-B.md` (신규)

*모든 신규/수정 파일은 200줄 이하 원칙 및 BOM 없음 규격을 100% 준수합니다.*

## 2. 작업 구현 내용
1. `dispatchPlan.logic.ts`: 순수 비즈니스 로직 구현
   - `computeStopWeight(items, itemDocs)`: 수량 × `unit_weight_kg` 집계 및 무게 정보 없는 품목 수 집계
   - `filterUnassigned(shipments)`: `!dispatch_sheet_id && delivery_method !== 'PARCEL' && !tracking_number`
   - `nextSheetNo(date, count)`: `DS-YYYYMMDD-nn` 포맷 발번
   - `planSheetSave(...)`: 최대 60곳, 출하 중복 체크, RELEASED 배차표의 DONE/FAILED 위치 고정 및 PENDING 변경/삭제 제어, 차량 적재 초과(`OVERLOAD`) 경고 산출
2. `geocode.ts`: 카카오 로컬 REST API 기반 좌표 변환
   - 키 누락 시 외부 호출 0회 즉시 null
   - 3초 타임아웃, 응답 파싱 실패 및 0건 검색 결과 시 null 반환 (예외 밖으로 전파 차단)
3. `dispatchBoard.ts` & `dispatch/route.ts`:
   - `GET /api/logistics/dispatch`: 날짜 형식 검증(400), V 권한(`canViewWarehouse`), 30일 경계 미배차 출하 및 지점 격리 필터링, 창고 품목 일괄 조회 기반 무게 계산, `ClientDeliveryAddresses` 조회 및 `canWrite` 응답
4. `dispatchSheets.ts` & `sheets/route.ts` & `sheets/[id]/route.ts`:
   - `POST /api/logistics/dispatch/sheets`: `DispatchCounters/{date}` 원자적 증가 발번, 활성 차량 스냅샷 저장, version 1, DRAFT 생성
   - `PUT /api/logistics/dispatch/sheets/[id]`: 트랜잭션 전 지오코딩 수행, StrictTransaction 읽기 전부 -> 쓰기 전부 구조 (version 충돌 409, 타 배차표/송장/완료 출하 배정 방지 409, 배차표/출하/배송지 주소 갱신)
   - `DELETE /api/logistics/dispatch/sheets/[id]`: DRAFT만 삭제 허용(409), 정차 출하 `dispatch_sheet_id=null` 원자적 초기화 후 하드 삭제
5. `firestore.indexes.json`:
   - `Shipments` (status ASC, created_at DESC) 복합 인덱스 1개 추가
   - `AccessLogOutbox` (created_at COLLECTION_GROUP ASC) 단일 필드 override 추가

## 3. verify 명령 실제 실행 결과 (exit code: 0)
명령: `node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/logistics/dispatch src/services/logistics src/lib/dispatch && npx vitest run src/app/api/logistics src/services/logistics src/lib/dispatch && node scripts/harness/line-guard.mjs && node -e "const j=require('./firestore.indexes.json');const has=j.indexes.some(i=>i.collectionGroup==='Shipments'&&i.fields.map(f=>f.fieldPath+':'+f.order).join(',')==='status:ASCENDING,created_at:DESCENDING');if(!has){console.error('Shipments 인덱스 없음');process.exit(1)}console.log('OK')"`

```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-dsp-b

 Test Files  29 passed (29)
      Tests  224 passed (224)
   Start at  02:15:40
   Duration  3.49s (transform 4.38s, setup 0ms, import 29.86s, tests 674ms, environment 5ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 처리하지 못한 항목
- 없음 (100% 완료)

## 5. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 관리자 앱(`COBIL-admin`) 사본 인덱스 동기화는 계약서 프론트매터 지침대로 클로드의 후속 계약에서 진행.
- `PLAN.md`는 커밋 제외 지침에 따라 커밋에 포함하지 않음.
