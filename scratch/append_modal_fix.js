const fs = require('fs');
const filePath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
let content = fs.readFileSync(filePath, 'utf8');

const newLog = `\n\n### 2026-07-20: 수금 관리 모달 팝업 복구 및 스크롤 뷰포트 가드 적용
- **문제 배경 및 의사결정**: 
  - 수금 관리 탭에서 '수금 등록' 버튼을 클릭해도 아무런 반응이 없는 버그가 발생했습니다.
  - 조사 결과, 훅(useSalesDashboard)에는 상태와 API 로직이 완벽하게 구성되어 있었으나, \`SalesClientWrapper\` 및 \`SalesCollectionsFrame\` 내에 실제 \`CollectionFormModal\` 팝업 UI 컴포넌트 마운트 로직이 **완전히 누락되어** 발생한 현상으로 판명되었습니다.
- **해결 및 의사결정**:
  1. **모달 UI 신설 및 바인딩**: 100줄 이내의 격리된 \`CollectionFormModal.tsx\` 컴포넌트를 생성하고 \`SalesClientWrapper.tsx\` 최하단에 조건부 마운트시켰습니다.
  2. **가상 키보드 스냅 뷰포트 가드 적용 (UX 방어)**: 모바일 장치에서 수금 등록 폼의 인풋 터치 시, 가상 키보드가 올라오며 \`SnapScrollContainer\`의 뷰포트 세로 길이가 압축되어 스냅 정렬(Jumping)이 덜컹거리는 치명적인 UX 결함 가능성을 사전에 차단했습니다.
  3. **SnapScrollContainer 인터페이스 확장**: 래퍼가 \`className="!snap-none"\`을 주입할 수 있도록 \`SnapScrollContainer\`에 \`className\` 프로퍼티 인터페이스를 뚫고 DOM 렌더러단에 병합(twMerge)시켰습니다. 모달이 열려있는 동안은 강제로 스냅 축이 소거됩니다.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[영업_수금_모듈]]
`;

if (!content.includes('수금 관리 모달 팝업 복구 및 스크롤 뷰포트 가드 적용')) {
  fs.writeFileSync(filePath, content + newLog);
  console.log('Appended successfully');
} else {
  console.log('Already exists');
}
