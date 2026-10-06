# PROGRESS_PURGE90

## 1. 실제 필드 이름 근거
- **COMPANY_TOMBSTONE_FIELDS** (`company_code`, `company_name`, `business_number`, `email`):
  - `company_code`, `company_name`: `src/app/api/auth/register-master/route.ts:87-88`, `src/app/api/companies/create-personal/route.ts:36-37`, `src/app/api/companies/delete/route.ts:20,46-47`
  - `business_number`: `src/lib/company/companyProfile.ts:40` (`biz_no` / `business_number` 호환), `src/services/finance/counterparties.ts:61`
  - `email`: `src/lib/company/companyProfile.ts:73`, `src/app/api/auth/register-master/route.ts:136`
- **USER_TOMBSTONE_FIELDS** (`uid`, `company_code`, `status`, `withdrawn_at`):
  - `src/app/api/auth/withdraw/route.ts:49-51` (`status: "WITHDRAWN"`, `withdrawn_at: new Date()`, `user_id`, `userData.company_code`), `src/app/api/auth/register-master/route.ts:135-138`

## 2. 저장소 파기 여부 및 근거
- **판정**: 저장소 파기 미구현 — 경로 규칙 불명확
- **근거 및 찾은 경로 목록**:
  - `backups/${company_code}/${backupId}.ndjson` (`src/lib/backup/exportCompanyData.ts:124`, 별도 백업 버킷)
  - `offline_uploads/${action.company_code}/${action.id}_${fObj.keyPath}` (`src/hooks/offline-sync/flushHelpers.ts:59`, 기본 Storage 버킷)
  - 인감/로고 등은 Cloud Storage가 아닌 Firestore 필드(`document_profile.logo_data_url`, `seal_data_url`)에 Base64 data URL 형태로 직접 보관됨 (`src/lib/company/companyProfile.ts:79-80`, `src/app/api/companies/profile/route.ts:102-104`)
  - 하나의 공통 접두어로 모이지 않고 여러 버킷과 인라인 데이터로 분산되어 있어, 오삭제 방지를 위해 파일 저장소 파기는 미구현으로 유지함.

## 3. 바꾼 기존 테스트
- `src/lib/subscription/moduleCatalog.test.ts`:
  - `it('가격 폴백 및 키 매핑이 owns_source 값과 일치한다 (카드 18 B 판매 재개)')`: scm 및 qms의 `sellable: true` 반영
  - `it('isPurchasable 판정: (scm, 없음)=true, (qms, 없음)=true, (core, 없음)=true (카드 18 B 판매 재개)')`: scm 및 qms 판매 가능에 맞춰 isPurchasable 기대 단언 수정

## 4. verify 실행 결과 (끝 10줄)
```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-purge

 Test Files  14 passed (14)
      Tests  86 passed (86)
   Start at  19:26:15
   Duration  1.73s (transform 790ms, setup 0ms, import 3.89s, tests 215ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
