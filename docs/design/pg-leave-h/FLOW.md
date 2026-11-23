---
feature: PG 연차 H 화면 — 유저플로우
status: 확정(2026-11-21). 초안(A:/lanes/_drafts/design/pg-leave-accrual/FLOW.md, fffadaaf 기준)을 PGR163~166 뒤 코드로 고침
선행: PRD.md, SPEC.md(이 폴더). 오류 문구는 SPEC §5, 화면 모양은 WIREFRAME.md
---
# FLOW — 화면 → 행동 → 시스템 반응 → 다음 화면

## 0. 공통
- 오류 본문은 `{error:{code,message}}`, 화면은 `V2Error.code` 로 SPEC §5 문구를 고른다. 서버 message 는 보이지 않는다.
- 쓰기는 Idempotency-Key 필수. 자동 재시도는 v2Mutate 가 같은 키로 한다. 신청 창은 창을 연 동안 키 하나를 재사용한다.
- 날짜는 KST 날짜 문자열. 기본 기준일은 잔여 응답의 `today`.
- 쓰기 성공·실패 뒤에는 관련 목록과 잔여를 다시 읽는다(서버가 롤백하므로 화면이 값을 추측하지 않는다).

## 1. 진입
| 누구 | 길 | 화면 |
|---|---|---|
| 모든 직원 | 메뉴 인사 > 근태·휴가 > 내 연차 → `/{lang}/hr/my-leave` (HrLayoutGate 본인용 예외) | E1 |
| 모든 직원 | 전자결재 > 작성 > 양식 "휴가신청서" | E2 |
| 인사 권한(canViewHR) | `/hr` 휴가 섹션 | M4(보조 탭으로 M1·M3) |

## 2. 직원
### E1 내 연차
1. 열림 → GET me/leave-balance.
   - 200, mode OFF(monthly·annual null) → 안내 문구, 카드·부여 내역 숨김. "휴가 신청"은 유지(비법정 휴가).
   - 200, 켜짐 → 카드 2개 + 띠(contract_expired · mismatch · holidays_unavailable) + 부여 내역. PROJECTED 부여가 있는 버킷은 "예상 포함". balance<0 이면 "부족".
   - 404 EMPLOYEE_NOT_FOUND / 그 밖 → 오류 문구 + 다시 시도.
2. 기준일 변경 → 같은 GET(as_of). 미래 날짜면 PROJECTED 가 늘어 "예상 포함"이 붙는다.
3. "휴가 신청" → E2. 보조 탭 "내 신청" → E3.

### E2 휴가 신청
1. 열림 → 키 생성 → GET me/leave-balance(as_of 없음 — 서버가 오늘로 계산, 응답 today 를 날짜 칸 기본값으로). 종류 = policies.
   - policies 0개 → "신청할 수 있는 휴가 종류가 없습니다…", 신청 비활성.
2. 시작일 입력 → GET 다시(as_of=시작일) → 종류·남은 시간 갱신. 종료일 비었거나 앞서면 시작일로.
3. 날짜 확정 → 사용 시간 자동(같은 평일 8 / 여러 날 평일×8 / 평일 0 이면 빈 칸 + "고른 기간에 평일이 없습니다."). 같은 날이면 반차 4·하루 8 버튼. 날짜를 다시 바꾸면 사용 시간도 다시 제안값.
4. 법정 종류 → 안내 + "신청 후 남는 시간(예상)". 음수면 경고(제출은 막지 않음 — 서버가 판정).
5. "신청" → POST me/leave-requests `{leave_policy_id, starts_on, ends_on, units}`.
   - 201 → 토스트 → 창 닫기 → E1·E3 재조회(신청 대기 증가). 키 새로 만듦.
   - 400 LEAVE_RANGE_INVALID·LEAVE_UNITS_INVALID·VALIDATION_ERROR, 403 LEAVE_TYPE_NOT_REQUESTABLE, 404 EMPLOYEE_NOT_FOUND, 409 INVALID_LEAVE_POLICY·LEAVE_CROSSES_GRANT_PERIOD·LEAVE_PERIOD_CLOSED·LEAVE_BALANCE_INSUFFICIENT, 503 LEAVE_HOLIDAYS_UNAVAILABLE → 창 위 문구, 입력 유지, 같은 키로 다시 신청 가능. 서버는 거부 때 행을 남기지 않는다.
6. "닫기" → 창 닫기(키 버림).

### E3 내 신청
1. 열림 → GET me/leave-requests(50건, 최신순). 상태 라벨은 display_status.
   - 0건 → "신청 내역이 없습니다." + "휴가 신청".
2. SUBMITTED 행 "철회" → 확인 대화 → POST me/leave-requests/{id}/cancel `{}`.
   - 200 → 토스트 "철회했습니다." → 목록·잔여 재조회(행은 "철회").
   - 404 NOT_FOUND · 409 INVALID_STATE → 문구 + 목록 재조회.
3. APPROVED 행 → 철회 버튼 없음, "승인된 휴가 취소는 인사 담당에게 요청하세요."

## 3. 관리자
### M4 신청 처리 (휴가 섹션 기본 보조 탭)
1. 열림 → GET r/leave-requests(취소 행 제외) + employees + leave-policies. 조회 연월로 거름.
2. SUBMITTED "승인" → POST transition `{from:'SUBMITTED', to:'APPROVED'}`.
   - 200 → 토스트 "승인했습니다." → 재조회(법정은 원장 USE 1행, 잔여 사용 증가).
   - 409 LEAVE_SCOPE_MISMATCH·LEAVE_CROSSES_GRANT_PERIOD·LEAVE_BALANCE_INSUFFICIENT·LEAVE_PERIOD_CLOSED·INVALID_STATE, 503 LEAVE_HOLIDAYS_UNAVAILABLE, 404, 403 → 행 아래 문구 + 재조회.
3. SUBMITTED "반려" → transition to REJECTED → 토스트 "반려했습니다." (반려 사유 칸 없음 — 서버에 없음).
4. APPROVED "승인 취소" → 사유 창(1~500자) → POST cancel `{reason}`.
   - 200 → 토스트 "승인을 취소했습니다." → 재조회(행은 목록에서 빠짐 — 창 안내로 미리 알림, 법정은 되돌림 1행으로 잔여 복구).
   - 409 LEAVE_PERIOD_CLOSED·ALREADY_CANCELLED·CONFLICT, 404, 403 → 창 위 문구, 창 유지.
5. DRAFT(옛 행) "제출" → transition to SUBMITTED → 승인과 같은 오류 갈래(LEAVE_UNITS_INVALID 포함).
6. "휴가 신청" → E2(관리자 본인).

### M1 직원별 연차
1. 직원 선택(없으면 "직원을 선택하세요") + 기준일 → GET leave-balance?employee_id=&as_of= + GET r/leave-ledgers?employee_id=.
   - 200 → 카드(admin: 입사일·마지막 재직일) + 부여 내역 + 원장(발생·사용·사용 되돌림·조정, 사유).
   - 403 · 404 EMPLOYEE_NOT_FOUND → 문구.
2. "연차 조정"(직원 선택·mode≠OFF) → M2.

### M2 조정
1. 열림 → 종류 연차, 날짜 = M1 기준일(없으면 M1 응답 today) → GET leave-balance(as_of=날짜) → 남은·사용 기간.
2. 시간·사유 입력 → 예상 = balance + 시간. 음수 → 경고 + 확인 체크 필요.
3. "조정 저장" → POST leave-adjustments.
   - 201 → 토스트 → 창 닫기 → M1 재조회.
   - 403 LEAVE_ADJUST_SELF_FORBIDDEN·FORBIDDEN, 404, 409 LEAVE_ACCRUAL_OFF·LEAVE_ADJUST_OUTSIDE_PERIOD, 400 → 창 위 문구.

### M3 연차 설정 (canManageHr 일 때 보조 탭)
1. 열림 → GET settings.
   - 403 → "권한이 없습니다." 만. 503 LEAVE_SETTINGS_INVALID → 문구.
2. 방식·출근 기준 변경 → 저장 활성. locked 면 방식 라디오 비활성.
3. "저장" → 방식이 OFF 에서 켜짐으로 바뀌면 확인 대화 → PUT `{mode, attendance_basis}`.
   - 200 → 응답으로 갱신(started_on 표시) + 토스트.
   - 409 LEAVE_MODE_LOCKED, 403, 400 → 문구.

## 4. 핵심 흐름 (375·1366 실측용)
직원 E1(잔여) → E2 신청 201 → E3 "제출" 행 확인 → [관리자] M4 승인 200 → 직원 E1 사용 증가·대기 감소 → [관리자] M4 승인 취소 200 → E1 복구.
로그인·자료가 없으면 화면 시험(목)과 미리보기에서 가능한 단계까지 확인하고 못 한 단계를 보고서에 적는다.
