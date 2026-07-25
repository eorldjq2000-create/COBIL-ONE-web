const fs = require('fs');
const text = `
## 8. 관리자 로그 모니터링 고도화 (날짜 필터 및 전체 검색)
- **요구사항**: 관리자 모니터링 페이지(활동 로그, 고객 에러 로그)에서 월별/일별 필터링 기능과 전체 대상 검색 기능(Full Text Search) 추가.
- **해결 과정 및 의사결정 이유**:
  1. **Firestore 쿼리 비용 최적화**: 모든 데이터를 불러온 후 클라이언트에서 필터링하면 Read 비용이 과도하게 발생할 수 있음. 따라서 startDate가 설정된 경우 Firestore Query 레벨에서 where(">=", startDate)를 1차로 걸어 최적화 수행.
  2. **종료일(endDate) 시분초 보정**: 자바스크립트 Date 객체 특성상 선택한 날짜가 00:00:00으로 설정되므로, 당일 전체를 포함하기 위해 endDate를 23:59:59.999로 강제 보정하여 데이터 누락 버그 사전 차단.
  3. **검색 Null Safety 처리**: 검색 시 에러 로그의 일부 필드(IP, UserAgent 등)가 null/undefined일 경우 발생하는 런타임 에러(TypeError)를 방지하기 위해 field?.toLowerCase().includes() 형태로 옵셔널 체이닝을 활용한 안전한 전체 검색 로직 적용 완료.
- **결과**: admin-logs/page.tsx 및 admin-logs/errors/page.tsx 두 화면에 시작일~종료일 달력 UI와 통합 텍스트 검색 창 신규 렌더링 완료.
`;
fs.appendFileSync('C:\\Users\\황령산PC-04\\안티그래비티 폴더\\second brain\\Diary\\2026\\07\\25\\2026-07-25_[코빌원]_어드민_UI수정_및_OCR_2차확장.md', text);
