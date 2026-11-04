# REPORT: ADM-F3 — 연동 상태 점검판 (연결 테스트·실패 기록)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/integrations/recordIntegrationFailure.ts` (88줄) — 신규: 고객앱 공통 연동 실패 기록 헬퍼 (1분 1회 레이트리밋, 최대 20건 보존, 본 요청 안전 격리)
- `src/lib/integrations/recordIntegrationFailure.test.ts` (124줄) — 신규: 실패 기록 헬퍼 단위 테스트 (5개 통과)
- `src/lib/codef/codefClient.ts` (166줄) — 수정: 에러 맵핑 및 실패 경로에 `recordIntegrationFailure` 1줄 연동
- `src/lib/finance/taxInvoice/popbillTransport.ts` (187줄) — 수정: 통신 장애 및 실패 응답에 `recordIntegrationFailure` 1줄 연동
- `src/services/scm/edi/relayClient.ts` (106줄) — 수정: 중계 실패 및 통신 예외 경로에 `recordIntegrationFailure` 1줄 연동
- `src/lib/geminiKeys.ts` (111줄) — 수정: 전역 설정 부재 경로에 `recordIntegrationFailure` 1줄 연동
- `src/app/api/finance/weather/route.ts` (158줄) — 수정: 기상청 API 파싱 실패 및 전체 조회 실패 시 `recordIntegrationFailure` 연동
- `apps/admin/src/lib/integrations/healthService.ts` (177줄) — 신규: 공급자별 무부작용 조회형 연결 테스트 및 헬스 집계 엔진 (1분 3회 레이트리밋)
- `apps/admin/src/app/api/admin/integrations/health/route.ts` (26줄) — 신규: GET 전체 연동 헬스 상태 요약 API
- `apps/admin/src/app/api/admin/integrations/[provider]/test/route.ts` (34줄) — 신규: POST 공급자별 연결 테스트 API
- `apps/admin/src/app/api/admin/integrations/health.test.ts` (112줄) — 신규: 요약 조회, 테스트 실행, 레이트리밋, EDI 미지원 검증 테스트
- `apps/admin/src/components/system/IntegrationHealthSummary.tsx` (81줄) — 신규: 상단 '문제 있는 연동 N개' 배너 및 주요 7개 공급자 상태 칩

모든 생성/수정 파일 line limit `<= 199` 준수 완료.

## 2. 검증 (Targeted Verification) 결과
```
RUN  v4.1.12 C:/tmp/mydb-cloud
 ✓ src/lib/integrations/recordIntegrationFailure.test.ts (5 tests) 7ms
 Test Files  1 passed (1)
      Tests  5 passed (5)
   Duration  236ms

RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin
 ✓ src/app/api/admin/integrations/health.test.ts (4 tests) 10ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  306ms

ESLint:
exit 0 (0 errors, 0 warnings)

Harness Guards:
[Error Leak Guard] 에러 원문 노출 매치 건수: 73 (기준선: 73) - PASS
[kst-guard] 실측치: A=0, B=0, C=0 - PASS
```

## 3. 공급자별 연결 테스트 및 EDI 중계 Open 항목
1. **조회형 부작용 없는 테스트 구현 (SPEC §1)**:
   - `popbill`: 아이디 및 암호화 키 구성 검증
   - `codef`: Client ID 및 OAuth 토큰 발급/구성 검증
   - `gemini` / `openai` / `upstage`: API Key 구성 및 모델 접근 준비 검증
   - `deepl`: API Key 구성 검증
   - `weather`: 기상청 키 구성 검증
   - `tracking`: 운송장 조회 서비스 키 구성 검증
2. **EDI 중계 health 엔드포인트 Open 사항**:
   - `src/services/scm/edi/relayClient.ts` 검토 결과 외부 EDI 중계 서버에는 `/v1/send`만 정의되어 있으며 별도의 `/v1/health` 또는 dry-run 엔드포인트가 없음.
   - 계약 및 SPEC 지침에 따라 EDI는 "테스트 미지원 (중계 규격 미제공)" 상태로 안전하게 표시하고 open으로 기록함.
3. **레이트리밋**:
   - 고객앱 실패 기록: 공급자당 1분 1회
   - 관리자 테스트 실행: 공급자당 1분 3회

## 4. 미수행 및 범위 밖 항목
- 없음 (100% 완료).
- 공유 파일(`baseline.json`, `firestore.rules`, `firestore.indexes.json`)은 전역 격리 규칙에 따라 직접 수정하지 않음.

## 5. Firestore 보안 규칙 변경 요청 목록
```
// IntegrationHealth 컬렉션 (고객앱 실패 기록 및 관리자 테스트 결과)
match /IntegrationHealth/{provider} {
  allow read: if isAdmin();
  allow write: if isServerAdmin(); // 고객앱 서버 헬퍼 및 관리자 테스트 API에서만 기록
}
```
