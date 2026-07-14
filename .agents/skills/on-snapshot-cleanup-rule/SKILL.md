---
name: Firestore 실시간 구독 정리 규칙
description: React 컴포넌트 생명주기에 맞추어 onSnapshot 실시간 구독을 안전하게 정리(unsubscribe)하고 메모리 누수 및 불필요한 DB 읽기 비용을 차단하는 가이드라인입니다.
---

# Firestore 실시간 구독 정리 규칙 (Firestore Subscription Cleanup Guideline)

이 스킬은 React 컴포넌트 내에서 Firestore의 실시간 동기화(`onSnapshot`)를 활용할 때 메모리 누수를 방지하고, 불필요한 Firestore DB 읽기 과금을 완벽히 차단하기 위한 개발 규격입니다.

---

## 1. useEffect 기반의 안전한 반환 패턴
* `onSnapshot` 함수는 호출 시 구독을 해제할 수 있는 **unsubscribe 함수**를 반환합니다.
* React의 `useEffect` 훅 내부에서 `onSnapshot`을 호출하고, clean-up 함수(반환 함수)에서 이를 반드시 실행하여 구독을 명시적으로 정리해야 합니다.

### ❌ 잘못된 예 (구독 누수 유발)
```typescript
useEffect(() => {
  if (!appUser?.company_code) return;
  // 구독은 시작되었으나 컴포넌트가 사라져도(unmount) 백그라운드에서 계속 동작함
  onSnapshot(doc(db, "Companies", appUser.company_code), (snap) => {
    setCompanyData(snap.data());
  });
}, [appUser]);
```

###  올바른 예 (Clean-up 함수 적용)
```typescript
useEffect(() => {
  if (!appUser?.company_code) return;
  
  const unsubscribe = onSnapshot(doc(db, "Companies", appUser.company_code), (snap) => {
    if (snap.exists()) {
      setCompanyData(snap.data());
    }
  }, (error) => {
    console.error("Firestore sync error:", error);
  });

  // 컴포넌트 언마운트 시 또는 appUser 변경 시 명시적으로 구독 해제
  return () => unsubscribe();
}, [appUser]);
```

---

## 2. 조건부 구독 제어 (Conditional Subscription)
* 사용자 로그인 상태가 끊기거나, 컴포넌트 렌더링에 필요한 파라미터가 유효하지 않을 때는 구독을 아예 시작하지 않거나 즉시 리턴 처리하여 불필요한 Firestore Connection 점유를 방지합니다.
* 에러 콜백 함수를 3번째 인자로 반드시 제공하여, 권한이 없어 발생하는 Firestore Rules 거부 오류가 콘솔 크래시를 일으키지 않도록 보호해야 합니다.
