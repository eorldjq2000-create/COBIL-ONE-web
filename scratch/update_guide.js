const fs = require('fs');

const path = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\00. 시스템 및 동기화 가이드.md';
let content = fs.readFileSync(path, 'utf8');

const newSection = `
## 🧠 4. AI 에이전트 글로벌 스킬(Custom Skills) 동기화 가이드

프로젝트 전용으로 만든 커스텀 AI 스킬들(예: 팩트체크 강제화, 트랜잭션 멱등성 규격 등)을 다른 컴퓨터에서도 **모든 프로젝트에 범용적으로** 적용하고 싶을 때 사용하는 방법입니다.

1. **백업 확인**: 현재 컴퓨터의 옵시디언 금고 내 \`도움되는것들/AI_글로벌_스킬_백업\` 폴더에 스킬들이 잘 백업되어 있는지 확인합니다. (이 폴더는 Github를 통해 새 컴퓨터로 자동 동기화됩니다.)
2. **새 컴퓨터에서 복사**: 새 컴퓨터에서 옵시디언 금고를 열고, \`도움되는것들/AI_글로벌_스킬_백업\` 폴더 안의 모든 항목(폴더 및 SKILL.md 파일들)을 복사합니다.
3. **글로벌 폴더에 붙여넣기**: 새 컴퓨터의 \`C:\\Users\\%USERNAME%\\.gemini\\config\\skills\` 경로(에이전트 글로벌 스킬 폴더)에 그대로 붙여넣습니다.
4. **즉시 적용**: 이제 새 컴퓨터의 에이전트는 어떤 폴더/프로젝트에서 열리든 해당 커스텀 스킬들을 기본 탑재한 상태로 똑똑하게 작동합니다.

---
`;

if (!content.includes('4. AI 에이전트 글로벌 스킬(Custom Skills) 동기화 가이드')) {
    const relatedIndex = content.lastIndexOf('🔗 **Related**:');
    if (relatedIndex !== -1) {
        const before = content.substring(0, relatedIndex);
        const after = content.substring(relatedIndex);
        fs.writeFileSync(path, before + newSection + after);
        console.log('Successfully inserted.');
    } else {
        fs.writeFileSync(path, content + '\\n' + newSection);
        console.log('Appended to end.');
    }
} else {
    console.log('Already exists.');
}
