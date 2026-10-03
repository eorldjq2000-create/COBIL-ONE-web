# FLOW — 품질 검사

> C4 Level 3 (Component) — 품질 화면·API·입고 검수·LOT 사이의 흐름. 화면 번호(Q1~Q6)는 WIREFRAME.md 와 맞춘다. 서버 규칙은 SPEC §2~§4.

## 1. 부품 지도

```
[SCM 구독사]                              [품질 구독사 (단독 포함)]
입고 검수 화면 ─ POST /api/scm            품질 대시보드 (components/qms/QmsDashboardView.tsx)
  INBOUND_CHECK                            ├ Q1 검사 대기 탭 ── GET /api/qms/inspections?status=PENDING_INSPECTION
  handleInboundCheck                       ├ Q3 검사 기준서 탭 ─ GET/POST/PATCH /api/qms/specs
   ├ (품질 미구독) 현행 그대로            ├ Q2 검사 입력 모달 ─ POST /api/qms/inspections/[id]/execute
   └ (품질 구독) lib/qms/inboundQuality.ts ├ Q5 특채 승인 ───── POST /api/qms/inspections/[id]/concession
        planQmsInbound  → 트랜잭션 전      ├ 기존 탭: 부적합 · LOT 보류 · 계측기 · 완제품
        writeQmsInbound → 트랜잭션 쓰기    └ 성적서 ─────────── POST /api/qms/coa (test_items 서버 채움)
   ↓ 쓰기
 InventoryLots(LOT) ←──────────── lib/qms/lotHold.ts (보류 API·검사 FAIL 이 공유)
 qms_inspection_results(PENDING)
 qms_specs ← 기준서 (서버 전용, 규칙 없음)
```

## 2. 사용자 경로

```
품질 > 검사 기준서 (Q3)
 └ [기준서 등록] Q4 모달: 품목(SKU) · 검사 유형 · AQL · 항목 표(이름·방법·단위·하한·상한·목표·치명) → POST /api/qms/specs
 └ 행의 [새 버전] → 같은 모달에 현재 항목을 채워 열고 변경 사유 필수 → POST (supersedes=현재 활성본)
    ├ 409 SPEC_SUPERSEDED → "다른 사람이 먼저 새 버전을 올렸습니다" + 최신 버전 다시 불러오기
    └ 409 SPEC_ALREADY_EXISTS → 새 버전 버튼으로 유도

품질 > 검사 대기 (Q1)   (SCM+품질: 입고 검수가 자동으로 채움 / 품질 단독: [검사 대기 등록] 으로 직접)
 └ [검사 대기 등록] 모달: 검사 유형 · 품목 · LOT 번호 · 수량 → POST /api/qms/inspections {pending:true}
 └ 행 [검사하기] → Q2 입력 모달
    ├ 열 때 해당 품목·유형의 활성 기준서를 GET → 없으면 "기준서가 없습니다. 기준서 탭에서 먼저 등록하세요"
    │   + [기준서 없이 검사(수량·불량 수만)] 보조 버튼 = 기존 모달(레거시 동작)
    ├ 시료 수는 로트 수량에서 서버 규칙과 같은 함수로 계산해 행 수 고정(클라이언트 미리보기 = 서버와 같은 judgeBySpec)
    ├ [판정 확인] → 확인 대화상자 → POST .../execute {spec_id, samples}
    │    ├ 400 INVALID_MEASUREMENT {row,item_no} → 해당 셀 빨간 테두리로 이동
    │    ├ 409 SPEC_SUPERSEDED {active_spec_id} → 토스트 + 새 기준서로 표 다시 그림(입력값은 항목 번호가 같을 때만 유지)
    │    ├ 409 ALREADY_INSPECTED → 토스트 "이미 다른 사람이 검사했습니다" + 목록 새로고침, 모달 닫기
    │    └ 200 → 판정 결과 화면: 합격 / 불합격(불량 시료 n · 허용 Ac) / LOT 상태 변화 한 줄
    └ 불합격이면 결과 화면에 [부적합(NCR) 등록] · [특채 승인 요청(승인자에게)] 안내

품질 > 품질 검사 현황 (기존 탭)
 └ 행에 판정 배지 + "특채" 보조 배지, [성적서] → 기존 CoA 모달(시험 항목 표가 채워짐)

품질 > LOT 보류 (기존 탭)
 └ 보류 모달의 LOT 입력이 GET /api/qms/lots 선택기로 바뀐다(사람이 id 를 타이핑하지 않음)
```

## 3. 입고 검수 흐름 (SCM + 품질)

```
창고 담당 입고 검수 확정 → POST /api/scm {INBOUND_CHECK}
 → 모듈·권한 게이트(canManageWarehouse) → 입력 검증(400, 쓰기 0)
 → planQmsInbound: 품질 구독? (role 없이 판정)
      ├ 아니오 → 이후 품질 코드 0줄 (응답 {success, inboundId} 그대로)
      ├ 읽기 오류 → 입고 진행 + qms_skipped_reason 기록
      └ 예 → 품목별 INCOMING 활성 기준서 조회
 → runTransaction
    [읽기] 창고 · 발주 · 발주 품목 · 창고 재고 (현행)
    [쓰기] 입고 문서 · 재고 증가 · Returns(불량) · 발주 상태 (현행)
           + 품질 구독: 품목마다 LOT_{inboundId}_{i}  (기준서 있으면 PENDING_INSPECTION + 검사 대기 문서, 없으면 RELEASED)
 → 응답 {success, inboundId, qms_pending: n}
 → (이후) Q1 대기 목록에 나타남 → 검사 → PASS: LOT RELEASED / FAIL: LOT HELD + NCR_TRIGGERED
```

## 4. 상태

```
검사 status:  PENDING_INSPECTION ─execute→ COMPLETED (PASS)
                     │                └──→ NCR_TRIGGERED (FAIL) ─concession→ CONDITIONAL_PASS
                     └─ CANCELLED (v1 은 API 없음, 맵만 정의)
LOT quality_status:  (입고, 기준서 있음) PENDING_INSPECTION ─PASS→ RELEASED
                                                       └─FAIL→ HELD ─보류 해제 API→ RELEASED
                                                                  └─특채→ RELEASED(+concession)
                     (입고, 기준서 없음 / 수동 합격) RELEASED     ※ 이미 HELD 인 LOT 은 PASS 여도 HELD 유지
```

## 5. 서버 흐름 (execute)

```
인증 → 쓰기 권한(qmsDenied) → 입력 검증(400, 쓰기 0: 시료 수·셀 타입·item_no)
 → runTransaction
    [읽기 전부] 검사 문서 → 기준서(spec_id) → LOT → (보류번호 채번 1회, 마지막)
    ├ 검사 상태 ≠ PENDING_INSPECTION → 409 (쓰기 없음)
    ├ 기준서 없음/비활성/구버전/품목·유형 불일치 → 404·409·400, 롤백
    ├ judgeBySpec(spec, samples, lot_size) → {defect_count, item_summary, judgment}
    └ [쓰기] 검사 결과(1회) → LOT 상태 → (FAIL) 보류 문서
 → 트랜잭션 후 logWORMEvent(실패해도 검사 유효, 서버 로그) — 자체 트랜잭션이라 안에 못 넣는다
```

## 6. 동시성·실패 정리

- 같은 대기 건을 두 명이 동시에 제출 → 트랜잭션이 상태를 다시 읽어 한 명만 성공(나머지 409).
- 기준서 새 버전과 검사가 겹침 → 기준서 활성 여부를 같은 트랜잭션에서 읽으므로 "v1 로 판정"이 확정되는 일이 없다(409 후 재입력).
- 대기 검사 문서 쓰기가 입고 트랜잭션과 한 몸이라 "재고는 올랐는데 검사 대기가 없는" 상태가 생기지 않는다(기준서 조회 읽기 오류는 예외 — `qms_skipped_reason` 로 흔적 남김).
- 입고 문서 id·LOT id 가 결정적이라 재시도해도 LOT 이 중복되지 않는다(`InboundOrders` 는 호출마다 새 id 이므로 같은 호출의 재실행만 해당).
