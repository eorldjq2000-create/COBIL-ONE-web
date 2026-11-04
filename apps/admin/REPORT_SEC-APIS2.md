# SEC-APIS2 완료 보고서

## 1. 개요
- **작업 목적**: 관리자 앱(COBIL-admin) 회사별 외부 연동 키 패널(CompanyApiConfigPanel)의 브라우저 직접 Firestore 접근 제거 및 서버 전용 엔드포인트(/api/admin/companies/[code]/api-keys) 이관
- **보안 강화**:
  - superAdmin 전용 접근 제어 (일반 관리자 403 차단)
  - GET 응답 시 평문 키/시크릿 원문 미반환 (설정 여부 boolean 및 client_id 마스킹만 반환)
  - PUT 요청 시 변경된 필드만 점 경로 없는 중첩 객체로 저장 ({merge: true})
  - 필드 삭제(clear) 시 FieldValue.delete() 적용
  - 감사 로그(logAuditEvent)에 원문 값 없이 변경된 필드명 목록만 기록
  - 회사별 팝빌 입력칸 완전 제거 및 전역 설정 안내 메시지 대체

## 2. 수정 및 생성 파일 (owns)
1. `src/app/api/admin/companies/[code]/api-keys/route.ts` (신규, 168줄)
2. `src/app/api/admin/companies/[code]/api-keys/route.test.ts` (신규, 138줄)
3. `src/components/companies/CompanyApiConfigPanel.tsx` (수정, 187줄)
4. `REPORT_SEC-APIS2.md` (신규)

## 3. 검증 결과
- **verify 명령 실행**:
```bash
cmd /c "node A:/안티그래비티/코빌원/MY-DB/scripts/harness/view-inline-guard.mjs --root . && node A:/안티그래비티/코빌원/MY-DB/scripts/harness/modal-portal-guard.mjs --root . && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/admin/companies/[code]/api-keys src/components/companies/CompanyApiConfigPanel.tsx && npx vitest run src/app/api/admin/companies && node -e \"const s=require('fs').readFileSync('src/components/companies/CompanyApiConfigPanel.tsx','utf8');if(/getDoc\(|setDoc\(|\"\"APIs\"\"|popbill_auth_key|popbill_id/.test(s)){console.error('브라우저 직접 접근·팝빌 칸 남음');process.exit(1)}console.log('OK')\""
```
- **Exit Code**: 0

### verify 마지막 10줄
```
[Modal Portal] PASS: 934 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)

 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-sec-apis2


 Test Files  5 passed (5)
      Tests  39 passed (39)
   Start at  02:22:41
   Duration  723ms (transform 320ms, setup 0ms, import 2.17s, tests 85ms, environment 0ms)

OK
```
