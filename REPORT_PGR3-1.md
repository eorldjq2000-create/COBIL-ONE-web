# REPORT PGR3-1

## 1. 등록 수
- 자원 22개 / 도메인 지도 2·3·4·10·20절 테이블 24개 (party·item 은 PGR3-0 master.ts 가 이미 등록 → 제외).
- 파일: domains/master2.ts(집계), master2_party/item/crm/eco/project.ts, master2_zod.ts(열 타입 도우미). 전부 200줄 이하.

## 2. 빠뜨린 테이블
- party, item — 이유: PGR3-0 에서 이미 등록(시험의 EXCLUDED 상수와 동일). 그 외 없음.

## 3. readOnly (4개)
- party_bank_account — 암호문·HMAC(bytea NOT NULL) 열을 범용 장치가 받을 수 없어 생성 불가 → readOnly. transitions 는 지도대로 남겨 둠.
- crm_stage_history — _history(추가 전용).
- eco_impact — ECO(APPROVED 보유)의 하위 행.
- drawing_revision — eco_id(부모 FK)로 승인된 ECO 에 붙을 수 있어 하위 행 규칙을 문자 그대로 적용(판단 사항; 완화는 클로드 결정).

## 4. 도메인 지도·스키마 어긋남 / 판단
- 테이블 상태 열 이름은 전부 status. 초기 상태는 전부 테이블 기본값과 일치(시험이 검증).
- crm_lead.lead_no·crm_opportunity.opportunity_no 는 document_no 가 아니라 일반 열 → 클라이언트가 보냄(필수). document_no 는 engineering_change_order 뿐(documentType ECO). effective_on 은 문서일자가 아니라 발효 예정일이라 docDateColumn 생략(오늘 KST 기준 번호).
- 프로젝트 상태를 지도 문구 그대로(PLANNED→ACTIVE→ON_HOLD→COMPLETED/CANCELLED) 옮겨 ACTIVE→COMPLETED 직행·ON_HOLD→ACTIVE 복귀가 불가. 지도 보완 필요.
- item_template·project_task 는 status 열이 있으나 지도에 전이가 없어 transitions 미설정(DB 기본값만).
- bytea 열 제외(createSchema 에서 뺌): party_contact.email_ciphertext·phone_ciphertext(→ 연락처 원문 저장 불가, masked_contact 만), party_bank_account 의 암호문·hmac. tsvector·배열 열 없음.
- listColumns 6~10개 기준: 열이 적은 테이블(party_role 5, uom 5 등)은 5개. 10개 초과 0.
- numeric: min_quantity(20,6) 정수부 14·소수 6, unit_price(20,4) 비음수, rate(9,6), probability(5,2) 0~100. bigint 금액은 정수 문자열.
- tax_unit_id NOT NULL 테이블 없음(전부 nullable) → 규칙 ① 해당 없음.
- 커밋은 절마다가 아니라 파일 공유(master2_zod 등)로 1회. PLAN.md 는 커밋에 넣지 않음.

## 5. 시험(포그라운드, 관련 파일만)
- pgr3_1_registry.test.ts 4/4 통과(ⓐ~ⓗ), pgr3_1_flows.test.ts 10/10 통과.
- 전체 itest run -c vitest.pg.config.mts 는 사용자 지시로 미실행(클로드 통합 시 실행).
- 실행한 verify 부분: tsc exit 0, line-guard PASS(0/0), eslint src/server tests/pg exit 0, error-leak-guard PASS(94/94), tests/pg 수정·삭제 diff 비어 있음, 금지 경로 diff 없음.

## 6. git log --oneline -10
d7e31640 feat(resources): PGR3-1 master2 도메인 지도 2·3·4·10·20절 22개 테이블 v2 자원 등록 및 시험
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
94f0010e fix(api): PGR2G 오류 원문 노출 제거·params 타입·v2 구독 게이트 등록·환율 null 처리
96b1efde docs(resources): PGR3-0b 작업 완료 보고서 작성
30f44421 feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현

## 7. git log -1 --format=%s
feat(resources): PGR3-1 master2 도메인 지도 2·3·4·10·20절 22개 테이블 v2 자원 등록 및 시험

## 8. verify 끝 20줄 (부분 실행)
```
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
eslint src/server tests/pg --max-warnings=0 → exit 0
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
tsc --noEmit exit 0 / pgr3_1_registry 4 passed / pgr3_1_flows 10 passed
```

## 9. 범위 밖 발견
- 없음.