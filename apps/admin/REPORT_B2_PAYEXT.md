# B2 결제 화면 연장 서버 라우트 이관 완료 보고서

## 1. 개요 및 목적
결제 관리 화면(`src/app/payments/page.tsx`)의 연장 버튼(+7일 / +30일)이 클라이언트에서 직접 Firestore `Users` 문서를 `updateDoc`으로 수정하면서:
1. 기존 만료일을 읽지 않아 잔여 기간이 소멸되는 문제
2. `planType`을 무조건 `'PERSONAL'`로 덮어써 기업 플랜 고객이 강등되는 문제
3. 웹훅 생성 결제 문서의 `uid` 필드를 읽지 못하고 `user_id`만 참조하여 대상을 찾지 못하던 문제를 해결하였습니다.

이미 올바르게 동작하는 서버 엔드포인트(`/api/subscriptions/extend`)로 호출 방식을 변경하고, 기존 만료일 기준 누적 연장, `planType` 보존, `user_id ?? uid` 폴백 해석, 서버 에러 메시지 직접 노출 및 감사 로그 연동을 완료하였습니다.

---

## 2. 수정한 파일 및 라인
- **`src/app/payments/page.tsx`**
  - lines 4-5: `doc`, `updateDoc` 제거 및 `auth` 임포트 추가
  - lines 88-113: `handleExtend` 시그니처 변경(`(payment: any, days: number)`), `user_id ?? uid` 폴백 검증, 둘 다 없을 시 즉시 안내 처리, `/api/subscriptions/extend` 서버 API 호출, 200 성공 후 `logAdminAction` 기록, 서버 에러 메시지 원문 노출
  - lines 222-229: 연장 버튼 호출부(`handleExtend(payment, 7)`, `handleExtend(payment, 30)`) 수정 및 라인 수 가드 준수

---

## 3. 완료 조건 검증 결과 (1 ~ 9)

### 1) B1 선행 확인 (`git log --oneline -3`)
```
3d502a4 fix(auth): verifyAdmin이 아무도 통과시키지 못하던 문제 + 시크릿 백도어 제거 (B1)
612d742 fix(subscription): 구독 관리 화면의 연장이 항상 400이던 문제 + 만료 기준일 (SUBEXT-A)
6803435 fix(subscription): 해지 상태가 고객 화면에 안 보이던 문제 + 웹훅 금액 대조 (C2)
```
- **판정**: PASS (B1 커밋 `3d502a4` 선행 반영 확인)

### 2) 클라이언트 직접 쓰기 제거
```bash
git grep -n "updateDoc(doc(db, 'Users'" src/app/payments/page.tsx
# 결과: 0건 (exit code 1)
```
```bash
git grep -n "updateDoc" src/app/payments/page.tsx
# 결과: 0건 (exit code 1)
```
- **바뀐 fetch 호출 블록**:
```tsx
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/subscriptions/extend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ uid: targetUid, daysToAdd: days })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '연장 처리에 실패했습니다.');
```
- **판정**: PASS

### 3) planType 제거 (`grep -n "planType" src/app/payments/page.tsx`)
```bash
git grep -n "planType" src/app/payments/page.tsx
# 결과: 0건 (exit code 1)
```
- **판정**: PASS (연장 경로에 planType 쓰기 0건)

### 4) daysToAdd 사용
```bash
git grep -n "daysToAdd" src/app/payments/page.tsx
# 결과:
src/app/payments/page.tsx:101:        body: JSON.stringify({ uid: targetUid, daysToAdd: days })
```
- **판정**: PASS

### 5) 감사로그 유지 (`grep -n "logAdminAction('EXTEND_SUBSCRIPTION'" src/app/payments/page.tsx`)
```bash
git grep -n "logAdminAction('EXTEND_SUBSCRIPTION'" src/app/payments/page.tsx
# 결과:
src/app/payments/page.tsx:106:      await logAdminAction('EXTEND_SUBSCRIPTION', payment.payment_id || payment.id, `${targetUid} 유저 구독 기간 ${days}일 연장`);
```
- **판정**: PASS (1건 이상 유지, 서버 응답 200 OK 이후에만 호출)

### 6) uid 해석 (`user_id ?? uid` 폴백 및 둘 다 없을 때 미호출 분기)
```tsx
  const handleExtend = async (payment: any, days: number) => {
    const targetUid = payment.user_id ?? payment.uid;
    if (!targetUid) {
      alert('이 결제 건에 연결된 사용자 정보가 없습니다.');
      return;
    }
```
- **판정**: PASS

### 7) 실패 메시지 (서버 메시지 그대로 노출)
```tsx
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '연장 처리에 실패했습니다.');
...
    } catch (error: any) {
      console.error('Extension failed', error);
      alert(error.message || '연장 처리 중 오류가 발생했습니다.');
    }
```
- **판정**: PASS (401/400/404 발생 시 서버의 에러 메시지가 그대로 사용자 알림에 전달)

### 8) 줄 수 (`payments/page.tsx` 최종 줄 수)
```bash
node -e "console.log(fs.readFileSync('src/app/payments/page.tsx', 'utf8').split('\n').length)"
# 결과: 250 (252 이하)
```
- **판정**: PASS (기준선 252 이하인 250줄 유지)

### 9) owns 밖 무손상 (`git status --short`)
```
 M AGENTS.md
 M PLAN.md
 M firestore.rules
 D src/app/api/summarize/route.ts
 M src/app/payments/page.tsx
 M src/app/system-api/page.tsx
 M vitest.config.mts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_B2_PAYEXT.md
?? REPORT_PUSH.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
- 이번 배치에서 수정한 파일: `src/app/payments/page.tsx`, `REPORT_B2_PAYEXT.md` (`owns` 범위 내)
- 그 외 파일은 배치 착수 전부터 존재하던 미커밋 파일로 일절 수정하지 않음.
- **판정**: PASS

---

## 4. 기계적 검증 결과 (`npm run harness`)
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
| 1 | typecheck | `npm run typecheck` | 0 | 9.68s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.17s | PASS |
| 3 | test | `npm run test` | 0 | 2.89s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 15.38s | PASS |
| 5 | build | `npm run build` | 0 | 38.28s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 5. 추가 사실 기록 및 발견 사항

1. **`handleRefund`의 동일한 `user_id`/`uid` 결함**:
   - `handleRefund`(`src/app/payments/page.tsx:55`, 호출부 `:233-241`)는 여전히 `payment.user_id`를 인자로 넘겨받고 있습니다.
   - 포트원 웹훅(`src/app/api/portone/webhook/route.ts:138`)은 결제 문서에 사용자를 `uid`로 저장하므로, 웹훅으로 인입된 결제 건의 경우 `handleRefund` 실행 시 대상 식별자 누락 문제가 발생할 수 있습니다.
   - 이번 배치에서는 계약에 따라 연장 경로(`handleExtend`)만 외과적으로 수정하였으므로, `handleRefund`의 식별자 문제는 별도 배치에서 다루어야 합니다.

2. **감사 로그가 두 컬렉션에 나뉜 채로 남는 상태**:
   - 서버 라우트 `/api/subscriptions/extend`는 `verifyAdmin.ts`를 통해 `audit_logs` 컬렉션에 이벤트를 남깁니다.
   - 클라이언트 화면(`src/app/payments/page.tsx`)의 `logAdminAction`은 어드민 감사 화면(`src/app/admin-logs/page.tsx`)이 현재 `AdminLogs` 컬렉션만을 조회하도록 구현되어 있어, 화면 가시성을 유지하기 위해 200 OK 응답 수신 후 `AdminLogs`에 기록을 남깁니다.
   - 이는 감사 화면 연동 유지를 위해 의도된 상태이며, 컬렉션 통합은 별도 배치 과제입니다.

3. **하지 못한 항목**:
   - 없음 (계약된 모든 요구사항 100% 완료).
