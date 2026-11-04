# ADMIN100 — 관리자 기능 실행 순서 (결정 D7)

> 선행: `ROADMAP100/MERGE-ADMIN.md`(관리자 → `apps/admin`). 설계: `docs/design/admin/<기능>/`(PRD·SPEC).

## F0–F5
| 순 | 계약 | 기능 | 위험 | 비고 |
|---|---|---|---|---|
| 1 | `ADM-F0` | 연동 키·스위치 통합 화면 | high | `ADM-INT1` 대체 — 키 입력 계획(D1)의 전제 |
| 2 | `ADM-F3` | 연동 상태 점검판 | medium | F0 뒤 |
| 3 | `ADM-F1` | 고객사 360 | medium | 독립 |
| 4 | `ADM-F2a` → `ADM-F2b` | 매출 지표·크론 → 화면 | high/low | |
| 5 | `ADM-F4` | 크론 실행 기록·모니터 | medium | 고객앱 크론 23개 감쌈 |
| 6 | `ADM-F5` | 개인정보 요구 처리함 | high | 기한 법령 확인 open |
