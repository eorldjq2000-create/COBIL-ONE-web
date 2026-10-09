# REPORT_L0a.md

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/inventory/lots/lotPurpose.ts` (신규, 58줄)
- `src/lib/inventory/lots/lotGuard.ts` (신규, 188줄)
- `src/lib/inventory/lots/lotGuard.test.ts` (신규, 130줄)
- `src/lib/inventory/lots/lotExpiry.ts` (신규, 51줄)
- `src/lib/inventory/lots/lotExpiry.test.ts` (신규, 67줄)
- `src/lib/inventory/lots/lotBalance.ts` (신규, 67줄)
- `src/lib/inventory/lots/lotBalance.test.ts` (신규, 113줄)
- `src/lib/inventory/lots/lotDto.ts` (신규, 144줄)
- `src/lib/inventory/lots/lotDto.test.ts` (신규, 98줄)
- `REPORT_L0a.md` (신규)
모든 신규 파일이 200줄 이하 원칙을 준수했습니다.

## 2. 필수 조건 ①~⑤ 충족 근거 (파일:줄)
- **필수 조건 ①**: `src/lib/inventory/lots/lotGuard.ts:81-87` — 식품 감소 시 `UNASSIGNED_WRITEOFF` 예외(consumes 0개, unassigned_qty = d)를 제외하고 `Σconsumes === d ∧ unassigned_qty === 0` 엄격 강제, 위반 시 409 `LOT_SELECT_REQUIRED` (EXTERNAL 미지정 1개는 `LOT_FOOD_UNASSIGNED_BLOCKED`).
- **필수 조건 ②**: `src/lib/inventory/lots/lotGuard.ts:88-93` — 식품 품목의 관대 목적(`ADJUST`, `DISPOSAL`, `LOT_RETURN`, `TEST`, `UNASSIGNED_WRITEOFF`) 감소 시 `approval` 필수 검사 및 `solo === true ∧ active_admin_count === 1` 1인 회사 대표 단독 승인 분기 구현, 위반 시 409 `LOT_FOOD_APPROVAL_REQUIRED`. 비식품은 검사 생략.
- **필수 조건 ③**: `src/lib/inventory/lots/lotGuard.ts:94-101` — 식품 `SUPPLIER_RETURN` 감소 시 `lotRef.inbound_id` 필수 및 고른 LOT의 `inbound_refs[].ref_id` 대조 검사, 불일치 시 409 `LOT_RETURN_REF_MISMATCH`.
- **필수 조건 ④**: `src/lib/inventory/lots/lotDto.ts:49-52` — 줄에 `lot_unassigned_qty` 키가 존재하면 모드와 무관하게 400 `LOT_UNASSIGNED_NOT_ALLOWED` 발생.
- **필수 조건 ⑤**: `src/lib/inventory/lots/lotPurpose.ts:19,21,29,31` — `lotPurpose` 목록 및 `APPROVAL_PURPOSES`에 `LOT_RETURN`과 `UNASSIGNED_WRITEOFF` 리터럴 추가.

## 3. 설계와 다르게 한 곳
- 없음 (설계 명세 D10~D22, 목적별 규칙 표, 결정 48A 1인 회사 단독 승인 및 필수 조건 ①~⑤를 100% 충실히 구현).

## 4. verify 실행 결과 및 끝 10줄 (exit code: 0)
```
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l0a

 Test Files  4 passed (4)
      Tests  34 passed (34)
   Start at  21:41:00
   Duration  301ms (transform 168ms, setup 0ms, import 294ms, tests 25ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 처리하지 못한 항목 및 범위 밖 발견 사항
- 처리하지 못한 항목: 없음
- 범위 밖 발견 사항: 없음
