# ADMIN-AUDIT2 완료 보고서

## 1. 개요
- **목적**: `firestore.rules`에서 `AdminLogs` 컬렉션의 클라이언트 직접 쓰기가 `allow write: if false`로 차단되어 있어, 기존에 클라이언트 SDK `addDoc`으로 직접 쓰기를 시도하던 4곳을 서버 경유 `logAdminAction` 3인자 호출로 전면 전환
- **소유 파일(`owns`)**:
  - `src/hooks/useSystemApi.ts`
  - `src/hooks/useCobilSettings.ts`
  - `src/components/companies/CompanyApiConfigPanel.tsx`
  - `REPORT_ADMIN_AUDIT2.md`
- **검증 결과**: `npm run harness` 5/5 게이트 전체 통과 (exit code 0)

---

## 2. 4곳 수정 위치 및 `targetId` 매핑

| 파일 경로 및 라인 | 액션 타입 (`actionType`) | 대상 리소스 ID (`targetId`) | 선정 이유 |
|---|---|---|---|
| `src/hooks/useSystemApi.ts:376` | `UPDATE_GLOBAL_MENUS` | `'global_menus'` | 글로벌 메뉴 설정 식별자 (계획서 확정값) |
| `src/hooks/useSystemApi.ts:417` | `UPDATE_GLOBAL_APIS` | `'global_apis'` | 글로벌 API 연동 설정 식별자 (계획서 확정값) |
| `src/hooks/useCobilSettings.ts:153` | `UPDATE_PRICING` | `'Pricing'` | 대상 Firestore 설정 문서 ID (`doc(db, 'SystemConfig', 'Pricing')`) |
| `src/components/companies/CompanyApiConfigPanel.tsx:93` | `UPDATE_COMPANY_API_DIRECT` | `companyId` | 설정이 변경된 대상 기업 고유 코드/ID (props) |

---

## 3. 완료 조건 검증 결과

### 조건 1. 클라이언트 직접 쓰기 0건 검증
- **실행 명령**:
  ```bash
  grep -rn "addDoc" src | grep -i adminlogs
  ```
- **실제 실행 결과**:
  ```
  (출력 0건, exit code 1)
  ```
  클라이언트 SDK를 통한 `AdminLogs` 직접 쓰기가 전체 소스코드에서 완벽히 0건임을 확인.

### 조건 2. 신원(uid/email) 미전달 검증
- **실행 명령**:
  ```bash
  grep -rn 'logAdminAction(' src | grep -c 'appUser'
  ```
- **실제 실행 결과**:
  ```
  0
  ```

#### 교체된 4곳의 3인자 호출 인용
1. **`src/hooks/useSystemApi.ts:376-380`**:
   ```ts
   await logAdminAction(
     'UPDATE_GLOBAL_MENUS',
     'global_menus',
     "글로벌 메뉴 및 세부내역 활성화 변경 완료"
   )
   ```
2. **`src/hooks/useSystemApi.ts:417-421`**:
   ```ts
   await logAdminAction(
     'UPDATE_GLOBAL_APIS',
     'global_apis',
     "글로벌 공유 API 연동 설정 변경 완료"
   )
   ```
3. **`src/hooks/useCobilSettings.ts:153-157`**:
   ```ts
   await logAdminAction(
     'UPDATE_PRICING',
     'Pricing',
     `모듈 요금제 변경 (기본: ${priceCore}, 물류: ${priceScm}, 회계: ${priceFinance}, 영업: ${priceSales}, 생산: ${priceProduction}, 인사: ${priceHr}, 결재: ${priceApproval})`
   )
   ```
4. **`src/components/companies/CompanyApiConfigPanel.tsx:93-97`**:
   ```ts
   await logAdminAction(
     'UPDATE_COMPANY_API_DIRECT',
     companyId,
     `${companyName}(${companyId}) 기업의 API 설정 변경 (날씨: ${apiWeatherEnabled}, 세무: ${apiTaxInvoiceEnabled}, 카드: ${apiCardEnabled}, 은행: ${apiBankEnabled})`
   )
   ```

### 조건 3. 죽은 catch 제거 및 성공 토스트 뒤 배치
`logAdminAction` 내부(`src/lib/auditLogger.ts`)에서 이미 try/catch 에러 처리 및 실패 토스트(`toast.error`)를 전담하므로, 호출부의 불필요한 중복 try/catch 블록을 제거했습니다. 또한 감사로그 실패 시의 토스트가 즉시 성공 토스트에 덮여 가려지지 않도록, 본 작업의 `toast.success` 직후로 호출 위치를 배치했습니다. 본 작업의 외부 try/catch는 그대로 유지되어 본연의 예외 처리를 수행합니다.

#### 코드 인용
1. **`src/hooks/useSystemApi.ts:373-385`**:
   ```ts
         toast.success("글로벌 메뉴 및 세부내역 활성화 설정이 저장되었습니다. 고객사 사이드바에 즉각 실시간 반영됩니다.")

         if (appUser) {
           await logAdminAction(
             'UPDATE_GLOBAL_MENUS',
             'global_menus',
             "글로벌 메뉴 및 세부내역 활성화 변경 완료"
           )
         }
       } catch (err) {
         console.error("Failed to save global menus config:", err)
         toast.error("설정 저장에 실패했습니다.")
       } finally {
         setIsSavingMenus(false)
       }
   ```
2. **`src/hooks/useSystemApi.ts:414-428`**:
   ```ts
         toast.success("글로벌 공유 API 설정이 성공적으로 저장되었습니다.")

         if (appUser) {
           await logAdminAction(
             'UPDATE_GLOBAL_APIS',
             'global_apis',
             "글로벌 공유 API 연동 설정 변경 완료"
           )
         }
       } catch (err) {
         console.error("Failed to save global shared APIs config:", err)
         toast.error("API 설정 저장에 실패했습니다.")
       } finally {
         setIsSavingGlobalApis(false)
       }
   ```
3. **`src/hooks/useCobilSettings.ts:150-164`**:
   ```ts
         toast.success('요금제 설정이 저장되었습니다.')

         if (appUser) {
           await logAdminAction(
             'UPDATE_PRICING',
             'Pricing',
             `모듈 요금제 변경 (기본: ${priceCore}, 물류: ${priceScm}, 회계: ${priceFinance}, 영업: ${priceSales}, 생산: ${priceProduction}, 인사: ${priceHr}, 결재: ${priceApproval})`
           )
         }
       } catch (e) {
         console.error(e)
         toast.error('요금제 설정 저장에 실패했습니다.')
       } finally {
         setIsSavingPricing(false)
       }
   ```
4. **`src/components/companies/CompanyApiConfigPanel.tsx:91-103`**:
   ```ts
         toast.success(`${companyName} API 연동 설정이 저장되었습니다.`)

         await logAdminAction(
           'UPDATE_COMPANY_API_DIRECT',
           companyId,
           `${companyName}(${companyId}) 기업의 API 설정 변경 (날씨: ${apiWeatherEnabled}, 세무: ${apiTaxInvoiceEnabled}, 카드: ${apiCardEnabled}, 은행: ${apiBankEnabled})`
         )
       } catch (err) {
         console.error("API settings save error:", err)
         toast.error("설정 저장에 실패했습니다.")
       } finally {
         setSaving(false)
       }
   ```

### 조건 4. Import 정리 내역
- **`src/hooks/useSystemApi.ts`**:
  - 추가: `import { logAdminAction } from '@/lib/auditLogger'`
  - 유지: `db` (`@/lib/firebase`), `doc, getDoc, setDoc` (`firebase/firestore` - 메뉴/API/대시보드 설정 조회 및 저장에 사용)
  - 제거: `addDoc, collection, serverTimestamp, onSnapshot` (더 이상 타 로직에서 사용되지 않음)
- **`src/hooks/useCobilSettings.ts`**:
  - 추가: `import { logAdminAction } from '@/lib/auditLogger'`
  - 유지: `collection` (`executeDeleteCompany`에서 `query(collection(db, "Users"))`로 사용), `serverTimestamp` (`updatedAt`, `deleted_at` 필드 기록에 사용), `doc, updateDoc, getDocs, query, where, writeBatch, getDoc, onSnapshot, setDoc`
  - 제거: `addDoc` (단독 제거)
- **`src/components/companies/CompanyApiConfigPanel.tsx`**:
  - 추가: `import { logAdminAction } from '@/lib/auditLogger'`
  - 유지: `db` (`@/lib/firebase`), `doc, getDoc, setDoc` (`firebase/firestore` - 기업 API 설정 조회/저장에 사용)
  - 제거: `auth` (`@/lib/firebase` - 불필요한 클라이언트 인증 참조 제거), `addDoc, collection, serverTimestamp` (`firebase/firestore`)

---

## 4. 검증 하네스 실행 결과 (`npm run harness`)

```
========================================
   COBIL-admin Harness Verification    
========================================

[Running] typecheck (npm run typecheck)...
[Running] line-guard (node scripts/harness/line-guard.mjs)...
[Running] test (npm run test)...
[Running] coverage (npx vitest run --coverage)...
[Running] build (npm run build)...

========================================
             Harness Results            
========================================
최종 결과: 5/5 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 10.36s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.20s | PASS |
| 3 | test | `npm run test` | 0 | 5.08s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 7.13s | PASS |
| 5 | build | `npm run build` | 0 | 26.26s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 5. 하지 못한 것 (미처리 항목)
- **없음**: PLAN.md의 모든 항목이 100% 이행되었으며 요구된 검증 게이트 5/5 모두 통과하였습니다.
