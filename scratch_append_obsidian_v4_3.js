const fs = require('fs');

const completedWorkPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';

const completedContent = `
### [2026-07-25] 전사 네이밍 컨벤션 표준화 및 자동 검증 파이프라인 구축
- **작업 내용**:
  1. \`CONVENTION.md\` 및 \`.cursorrules\` 작성하여 AI 및 개발자 코딩 표준 강제.
  2. \`.eslintrc.json\`에 \`no-restricted-syntax\` 룰 추가 (\`companyCode\` 등 스네이크 케이스 위반 키워드 금지).
  3. \`Husky\` 및 \`lint-staged\` 설치하여 커밋 전 린트 및 타입 에러 발생 시 자동 차단.
- **관련 대화 기록**: [[대화기록_네이밍표준화_자동검증_파이프라인]]
`;

function appendSafely(filePath, contentToAppend) {
    let fileContent = '';
    if (fs.existsSync(filePath)) {
        fileContent = fs.readFileSync(filePath, 'utf8');
    }
    
    // Check if the signature string exists to guarantee idempotency
    const signature = contentToAppend.split('\n').find(line => line.trim().startsWith('### '));
    if (fileContent.includes(signature.trim())) {
        console.log(`Already appended to ${filePath}`);
        return;
    }

    fs.appendFileSync(filePath, '\n' + contentToAppend, 'utf8');
    console.log(`Successfully appended to ${filePath}`);
}

appendSafely(completedWorkPath, completedContent);
