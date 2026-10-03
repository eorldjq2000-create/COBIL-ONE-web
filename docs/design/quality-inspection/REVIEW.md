# REVIEW — 품질검사 적대 검수 판정

> 사장님 취지(판정 기준): 흩어진 개별 도구를 쓰던 회사가 필요한 모듈만 저렴하게 옮겨오게 한다 — 품질(QMS)은 완성 전까지 판매하지 않는다(2026-10-02 결정), 완성 기준은 "검사 결과가 실제로 재고 사용을 막고 기록이 위변조되지 않는 것".
> 검수: 코덱스(gpt-5.6-sol) 20항목(원문 `REVIEW_RAW.md`) → 판정: 클로드(최종, 2026-10-03). **이 표가 PRD·SPEC·FLOW·WIREFRAME 보다 우선한다.** '수용'은 REVIEW_RAW 의 "고칠 문장"을 그대로 채택한다.

| # | 지적 요지 | 판정 | 비고 |
|---|---|---|---|
| 1 | `role==='admin'` 이 구독을 우회 | 반려 | `admin` 은 코빌 플랫폼 관리자 전용 역할이다(COBIL-admin `admin-team/page.tsx:44`, MY-DB `buildAdminAppUser` company_code null). 고객 회사가 부여할 경로 없음 — 가입은 master/staff 만(`register-master:119`·`register-staff:132,160`), set-claims 는 rankWeight 만 바꾼다 |
| 2 | 입고 재시도가 입고·재고·LOT 를 중복 생성 | 수용 | INBOUND_CHECK 에 Idempotency-Key 필수 + 요청 해시 |
| 3 | HOLD 가 재고 사용을 실제로 막지 않음 | 부분 수용 | "자동 격리" 표현 삭제. v1: 검사 대기·불합격 수량을 품목 `qc_hold_qty` 로 잡고 출하·생산 소비·창고 이동 서버 경로가 가용 = quantity − qc_hold_qty 로 검사(LOT 단위 출고 추적은 v2). 별도 배치 I2b |
| 4 | corrections 로 FAIL→PASS 우회 | 수용 | corrections 는 감사 표시용, 판정·상태·특채·CoA 판정에 영향 없음, PATCH 허용 필드 목록 |
| 5 | WORM 실패 무시 | 반려 | 전사 규칙: `logWORMEvent` 는 해시 체인 때문에 자체 트랜잭션이라 커밋 후 호출·실패 시 경고 로그(R1 판매반품 REVIEW #12 와 동일). outbox 는 전사 과제로 따로 |
| 6 | AQL 예시 수치 모순 | 수용 | LOT 120·Level II·AQL 2.5 → 시료 20, Ac 1/Re 2 |
| 7 | 검사 멱등키 검증·본문 동일성 없음 | 수용 | 키 길이·문자 제한, 해시 저장, 다르면 409 |
| 8 | 구독 조회 실패 시 입고 진행(fail-open) | 수용 | 503, 쓰기 0 |
| 9 | 규격 조회가 트랜잭션 밖 | 수용 | 트랜잭션 안에서 재확인, 버전 다르면 409 |
| 10 | 활성 규격 다건 | 수용 | 409 MULTIPLE_ACTIVE_SPECS |
| 11 | CoA 멱등 없음 | 수용 | 검사 ID·판정 버전당 1건 |
| 12 | 본인 승인 규칙 충돌 | 수용 | 분리 원칙, 1인 회사만 `single_user_override` + 사유 |
| 13 | QMS 권한이 생산 권한에 묶임 | 수용 | `canViewQms`·`canWriteQms` + 특채 승인 = 직급 규칙. 판매 전 마무리 |
| 14 | QMS 단독 구독사가 직원 초대 불가(`/api/hr/**`) | 수용(공통) | 직원 초대·가입·승인은 모든 모듈 공통 기능 — 인원 과금 배치(seat-billing)에서 초대 API 게이트를 "활성 모듈 1개 이상"으로 |
| 15 | 단독 결제 후 권한 전환 계약 없음 | 수용(공통) | seat-billing 의 `applySubscriptionPayment` 통일로 해결 |
| 16 | 규격 있는 품목의 레거시 검사 우회 | 수용 | |
| 17 | 200건 상한·커서 없음 | 수용 | limit+cursor, 전체·미처리 건수 |
| 18 | 특채 요청 버튼이 저장 안 함 | 수용 | 검사 문서에 `concession_request` 저장 + 승인 대기 목록 |
| 19 | 수동 LOT 참조 검증 없음 | 수용 | |
| 20 | 시각 저장 형식 혼재 | 수용 | 저장 UTC ISO/serverTimestamp, 표시·문서번호만 KST |

## 배치
- **I2a** 규격·검사·판정·특채·CoA·멱등(#2·#4·#6~#12·#16~#20).
- **I2b** 재고 사용 차단 `qc_hold_qty`(#3) — 출하(R1 이후)·생산 소비·이동 경로 수정이라 R1 머지 뒤.
- 온보딩 #10(CAPA 상향·CoA 멱등)도 I2a 에 포함.

## 다음 확인
- QMS 판매 개시 시점은 사장님 결정(I2a·I2b 완료 후 보고).
