# REPORT_HI4: HI4 입사·퇴사 이벤트 훅 (기존 흐름 무수정 원칙)

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 및 파일 위치 | 검증 결과 |
|---|---|---|---|
| **① 이벤트 헬퍼** | `emitInsuranceEvent(db, {type, cc, uid, name, date, source, workType, actor})`: HI1 규칙 + `create`, 이미 있으면 무시, 절대 throw 하지 않음(고정문구만 `console.error`) | `src/services/hr/insurance/emitInsuranceEvent.ts` (106줄)<br>- `InsuranceEvents/{type}_{uid}_{date}` 멱등 키 생성 및 `docRef.create(eventData)`<br>- 이미 존재하는 문서(code 6, already-exists) 무시<br>- 주민번호·전화번호·이메일 필드 0개 보장<br>- 에러 객체 출력 없이 `[INSURANCE_EVENT] 이벤트 기록 실패` 고정 로깅 | 통과 (`emitInsuranceEvent.test.ts` 6개 단언 통과) |
| **②-1 호출 위치: register-staff** | register-staff 트랜잭션 성공 뒤(`accepted` 변수 스코프 확인), ACQUIRE 이벤트 1회 호출 | `src/app/api/auth/register-staff/route.ts` (199줄)<br>- 트랜잭션 성공 후 `acceptedStaff` 및 `registeredCompanyCode` 확인 후 `emitInsuranceEvent` 호출 | 통과 (`route.insurance.test.ts` 5개 단언 통과) |
| **②-2 호출 위치: approve-staff** | `targetUserRef.update(update)` 뒤, ACQUIRE 이벤트 호출 | `src/app/api/companies/approve-staff/route.ts` (129줄)<br>- 승인 업데이트 성공 후 `emitInsuranceEvent` 호출 | 통과 (`route.insurance.test.ts` 5개 단언 통과) |
| **②-3 호출 위치: revoke** | revoke `update` 뒤, LOSE 이벤트 호출 | `src/app/api/companies/staff-update/route.ts` (155줄)<br>- `case 'revoke':` 내부 권한 해제 후 `emitInsuranceEvent` 호출 | 통과 (`route.insurance.test.ts` 4개 단언 통과) |
| **②-4 호출 위치: leave-company** | 트랜잭션 안에서 읽은 `company_code`, `user_name`을 바깥 변수로 빼서 트랜잭션 뒤 호출 | `src/app/api/auth/leave-company/route.ts` (102줄)<br>- 트랜잭션 내에서 `leavingCompanyCode`, `leavingUserName`, `leavingUserData` 추출 후 트랜잭션 외부에서 `emitInsuranceEvent` 호출 | 통과 (`route.insurance.test.ts` 4개 단언 통과) |
| **②-5 호출 위치: staffUpdateExecutor** | `workTypeChanged` 로그 블록 옆(퇴직자·제한형태 LOSE, 복귀 ACQUIRE), `join_date` 변경 블록 옆 ACQUIRE | `src/app/api/hr/staff/staffUpdateExecutor.ts` (183줄)<br>- 퇴직자/제한직종 전환 시 LOSE, 복귀 시 ACQUIRE<br>- `join_date` 변경 시 ACQUIRE 호출 | 통과 (`staffUpdateExecutor.insurance.test.ts` 5개 단언 통과) |
| **③ 200줄 초과 위험 대응** | register-staff, staffUpdateExecutor 초과 시 parts 파일 분리 | - `src/app/api/auth/register-staff/registerStaffErrors.ts` (23줄)<br>- `src/app/api/hr/staff/staffUpdateExecutor.parts.ts` (171줄)<br>- 모든 대상 파일 200줄 이하 엄격 준수 | 통과 (`line-guard.mjs` PASS) |

---

## 2. 변형 입력 테스트 목록

새로 작성된 6개 테스트 파일(`*.test.ts`, `*.insurance.test.ts`)에서 요구된 6가지 변형 입력 시나리오를 전수 검증했습니다.

| 변형 입력 시나리오 | 테스트 파일 및 테스트 케이스 명칭 | 결과 |
|---|---|---|
| **1. 헬퍼 throw(Firestore 에러) 시 본 흐름 200 유지** | - `src/app/api/auth/register-staff/route.insurance.test.ts` ("헬퍼가 throw 하는 상황에서도 회원가입 성공(200) 응답 유지")<br>- `src/app/api/companies/approve-staff/route.insurance.test.ts` ("헬퍼가 throw 하는 상황에서도 승인 흐름 200 정상 반환")<br>- `src/app/api/companies/staff-update/route.insurance.test.ts` ("헬퍼가 throw 하는 상황에서도 권한 해제 200 정상 반환")<br>- `src/app/api/auth/leave-company/route.insurance.test.ts` ("헬퍼가 throw 하는 상황에서도 퇴사 흐름 200 정상 반환")<br>- `src/app/api/hr/staff/staffUpdateExecutor.insurance.test.ts` ("헬퍼가 throw 하는 상황(Firestore 오류)에서도 오류 전파 없이 정상 완료된다") | PASS |
| **2. 같은 uid·날짜 2회 호출 시 create 1회 (멱등성)** | - `src/services/hr/insurance/emitInsuranceEvent.test.ts` ("같은 uid·날짜로 2회 호출 시 이미 존재하는 경우 무시하고 에러 없이 완료") | PASS |
| **3. 비제한 work_type 변경(정규→계약) 시 이벤트 0건** | - `src/app/api/hr/staff/staffUpdateExecutor.insurance.test.ts` ("work_type 이 알바·프리랜서·퇴직자 전환 아닌 변경(예: 정규→계약)은 이벤트 0건") | PASS |
| **4. join_date 누락 시 오늘 KST 기본값 적용** | - `src/services/hr/insurance/emitInsuranceEvent.test.ts` ("join_date 가 누락된 경우 오늘 KST 날짜로 대체")<br>- `src/app/api/companies/approve-staff/route.insurance.test.ts` ("join_date 가 없는 경우에도 에러 없이 오늘 KST 날짜 기반 이벤트 발생") | PASS |
| **5. 주민번호·이메일·전화 필드 0개 (개인정보 보호)** | - `src/services/hr/insurance/emitInsuranceEvent.test.ts` ("저장 문서에 주민등록번호, 이메일, 전화번호 필드가 포함되지 않는다") | PASS |
| **6. 거부된 요청(400/403) 시 이벤트 쓰기 mock 0회** | - `src/app/api/auth/register-staff/route.insurance.test.ts` ("초대 코드 없이 가입 신청 시 승인 전이므로 4대보험 취득 이벤트가 발생하지 않는다")<br>- `src/app/api/companies/approve-staff/route.insurance.test.ts` ("거부된 요청(권한 부족 403)에서는 이벤트 쓰기 mock 0회 단언")<br>- `src/app/api/companies/staff-update/route.insurance.test.ts` ("거부된 요청(권한 부족 403)에서는 이벤트 쓰기 mock 0회 단언")<br>- `src/app/api/auth/leave-company/route.insurance.test.ts` ("거부된 요청(인증 누락 401)에서는 이벤트 헬퍼 호출 0회", "거부된 요청(회사 소속 없음 400)에서는 이벤트 헬퍼 호출 0회") | PASS |

---

## 3. verify 명령 실제 실행 결과 (끝 10줄)

```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

- 전체 게이트 검증 상태: `exit 0`
- 33개 테스트 스위트, 170개 테스트 전체 통과 (0 failures)
- TypeScript(`tsc --noEmit -p .`) 컴파일 오류 0건
- ESLint(`--max-warnings 0`) 0 warning / 0 error
- 파일 라인 수 가드: 모든 신규 및 수정 파일 <= 200줄
