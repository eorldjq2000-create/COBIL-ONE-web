# 고객 조회 포털(거래처용) 화면 — PRD (D13, 2026-11-04 사장님 "1번: 서버 기준으로 새로 설계")
## 왜
코빌원 고객사의 **거래처**가 직접 로그인해 자기 주문·출하·청구서·잔액을 본다 → 고객사 직원의 전화·메일 응대가 준다. 서버는 완료(`src/app/api/portal/*` — P-1~P-8·P-12: auth/{login,logout,password}, me, summary, orders(+[id]), shipments(+[id]/delivery-note), invoices, ledger), **화면 0개**, 메뉴 `sales?tab=portal` disabled. 원본 설계서는 사장님 PC(`A:/안티그래비티/코빌원/_next/design/고객조회포털/`)에 있음 — 서버 계약이 원본을 반영하므로 서버 응답을 기준으로 설계, 원본과 다르면 원본 우선(REPORT open).
## 범위
거래처 화면: 로그인·비밀번호 변경, 요약(대시보드), 주문 목록·상세, 출하 목록·거래명세서 보기/PDF, 청구서 목록, 거래 원장(잔액). 고객사 쪽: 메뉴 활성화(포털 관리 화면 P-12 는 이미 있음).
## 범위 밖
거래처의 주문 입력(조회 전용), 결제.
## 성공 기준
거래처는 자기 거래처 데이터만(서버 격리 — rules 시험 `tests/rules/portalIsolation.rules.test.ts` 존재), 모바일 375px 사용 가능, 서버 오류 문구 그대로 노출 금지.
