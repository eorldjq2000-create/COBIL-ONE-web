# F12 데모 회사 — SPEC
## 1. 생성
관리자 API POST `/api/admin/demo-companies` `{template, label}` → 회사 코드 `DEMO-{yyMMdd}-{rand4}`, `Companies/{cc}` `{isDemoMode:true, demo_expires_at, subscriptionStatus:'TRIAL'}`, Firebase Auth 계정 3개(`demo+{cc}-{role}@cobil.kr` 형식 — 실제 메일 발송 없음, 비밀번호는 화면에 1회), 시드 데이터는 **E2E 시드 스크립트(E2E-0)를 재사용**(같은 생성기 — 중복 구현 금지).
## 2. 보호
데모 회사는: 결제·포트원·팝빌·CODEF·EDI 실제 호출 차단(각 공급자 진입점에서 `isDemoMode` 면 목/거부), 이메일·푸시 발송 차단, 데이터 내보내기 허용.
## 3. 초기화·정리
POST `…/{cc}/reset`(하위 컬렉션 삭제 후 재시드 — 배치 500건 단위), 일 1회 크론이 만료 데모 삭제(기존 `company-purge` 경로 재사용 검토).
## 4. 시험
코드 접두사·플래그, 외부 호출 차단, 초기화 후 시드 건수 동일, 실회사 데이터 0건 접촉(삭제 범위 단언).

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
