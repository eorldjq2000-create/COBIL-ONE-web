---
name: Firestore 보안 규칙 및 데이터 스키마 검증
description: Firestore Security Rules 단에서 데이터 타입, 허용 필드 스펙 및 필수 값을 정규식으로 엄격히 필터링하여 악의적인 데이터 오염을 차단하는 보안 규격입니다.
---

# Firestore 보안 규칙 및 데이터 스키마 검증 (Firestore Schema Validation)

이 스킬은 데이터베이스의 무결성을 지키고 불법적인 비즈니스 로직 우회 행위를 차단하기 위해, Firestore 서버 측 보안 규칙(`firestore.rules`) 단에서 스키마 수준의 데이터 유효성 검증을 수행하는 보안 가이드라인입니다.

---

## 1. 클라이언트 데이터 무결성 규칙 (Client-Side Constraint Validation)
* 클라이언트(웹 앱) 측의 validation 코드는 사용자 편의를 위한 것이며 보안 방어선이 될 수 없습니다. 악의적으로 클라이언트 SDK 코드를 수정하여 원시 API 호출을 보낼 수 있으므로, **Firestore Security Rules 단에서 스키마 타입을 검증**해야 합니다.
* **보안 규칙 검증 패턴**:
  * **타입 검사**: 들어오는 필드의 데이터 형식이 올바른지 검사합니다. (예: `request.resource.data.base_salary is int`)
  * **필수 필드 존재 여부**: 데이터에 누락되어서는 안 되는 주요 필드가 전부 포함되어 있는지 확인합니다. (예: `request.resource.data.keys().hasAll(['employee_uid', 'base_salary', 'month'])`)
  * **값 범위 및 정규식 제한**: 수량이나 금액이 음수(-)가 되지 않도록 제어하고, 이메일 등의 텍스트 형식을 정규식으로 검증합니다.

---

## 2. 보안 규칙 스키마 작성 예시 (`firestore.rules`)
```javascript
service cloud.firestore {
  match /databases/{database}/documents {
    match /Companies/{companyCode}/Payrolls/{payrollId} {
      allow write: if request.auth != null 
        && request.resource.data.keys().hasAll(['employee_uid', 'base_salary', 'month'])
        && request.resource.data.base_salary is int
        && request.resource.data.base_salary >= 0
        && request.resource.data.month.matches('^[0-9]{4}-[0-9]{2}$');
    }
  }
}
```
* 위 예시처럼 작성된 규칙은 비정상적으로 조작된 결제 데이터나 급여 데이터의 DB 저장을 즉각 차단하여 서비스 데이터를 보호합니다.
