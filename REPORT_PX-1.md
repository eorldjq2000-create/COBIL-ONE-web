# REPORT_PX-1

## 1. 수정 파일 목록 (owns 대조)
- `src/lib/logistics/waybill/waybill.ts` (수정: TrackingStatus에 'RETURNED' 추가)
- `src/lib/logistics/waybill/sweettrackerCodes.ts` (신규: 우리 택배사 코드 -> 스윗트래커 t_code 매핑 표 및 조회 함수)
- `src/lib/logistics/waybill/sweettrackerAdapter.ts` (신규: 스윗트래커 조회 어댑터 및 순수 변환 함수)
- `src/lib/logistics/waybill/sweettrackerAdapter.test.ts` (신규: §11-4 단위 테스트)
- `src/lib/logistics/waybill/adapter.ts` (수정: TrackResult events 필드, GlobalApisConfig provider 필드, selectAdapter provider 분기)
- `src/lib/logistics/waybill/adapter.provider.test.ts` (신규: provider 선택 단위 테스트)
- `src/lib/logistics/waybill/apiAdapter.ts` (수정: summarizeTrackingStatus에 RETURNED 분기 추가)
- `src/lib/logistics/waybill/apiAdapter.returned.test.ts` (신규: §11-5 단위 테스트)
- `src/lib/logistics/waybill/trackingSchedule.ts` (신규: nextTrackingAt 순수 함수)
- `src/lib/logistics/waybill/trackingSchedule.test.ts` (신규: §11-6 단위 테스트)
- `src/app/api/external-apis/tracking/route.ts` (수정: selectAdapter 기반 조회 통합, taekbae.net 직접 호출 제거)
- `src/app/api/external-apis/tracking/route.adapter.test.ts` (신규: 발주 추적 API 어댑터 연동 테스트)
- `REPORT_PX-1.md` (신규: 본 보고서)

## 2. verify 실제 출력 및 exit code
- Exit code: 0
- verify 실행 결과 (끝 10줄):
```
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 Test Files  43 passed (43)
      Tests  300 passed (300)
   Start at  04:07:08
   Duration  5.68s (transform 5.24s, setup 0ms, import 51.68s, tests 875ms, environment 9ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 3. 처리하지 못한 항목
- 없음 (모든 할 일 완료)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/app/api/logistics/shipments/[id]/tracking-refresh/route.ts` 130행: 계약서에 명시된 대로 PX-5 몫으로 수정하지 않고 기존 selectAdapter 호출 유지.
