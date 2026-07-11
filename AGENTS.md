<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## 핵심 비즈니스 로직 API 처리 규칙 (Core Business Logic API-First Rule)
- **원칙**: 재고 증감, 결제 내역 갱신, 회계 전표 작성 등 시스템의 무결성이 중요한 데이터 변동 트랜잭션은 절대 프론트엔드(클라이언트 측 Firestore SDK)에서 직접 수행하지 마세요.
- **해결책**: 반드시 Next.js API Routes (Serverless Functions)를 생성하고, `firebase-admin`을 사용하여 서버 사이드 트랜잭션으로 처리해야 합니다.
- **역할 분담**: 프론트엔드는 폼 입력 데이터 수집 및 API 호출(`fetch`) 후 응답(상태) 업데이트만 수행하며, 보안 검증 및 실제 DB 수정은 오직 백엔드 API가 전담합니다.
