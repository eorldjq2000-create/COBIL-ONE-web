const fs = require('fs'); 
const path = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\00_대시보드.md'; 
let content = fs.readFileSync(path, 'utf8'); 
const summary = `

### 📅 2026-07-20 (메인 랜딩 페이지 전면 개편: Scroll-Driven 3D Dashboard 적용)
**배경 및 대화 맥락**:
- 사장님께서 기존 템플릿형 랜딩 페이지를 탈피하고, 첫 방문 고객이 "혹할 수 있는(Wow-factor)" 압도적 경험을 제공하되, "거짓된 마케팅 용어 없이 우리가 실제 구현한 기능(오프라인 PWA, 1-by-1 스크롤, 권한 격리 등)"만 정직하게 노출하라고 지시하셨습니다.
- 이에 따라 Apple 스타일의 Scroll-Driven Animation(스크롤에 따라 화면이 렌더링되는 기법)과 Lerp(선형 보간) 기반의 감속 물리 엔진을 도입하기로 결정했습니다.

**의사결정 및 조치 내용**:
1. **Hero 섹션 고도화**: 단순 이미지가 아닌, 100vh 스크롤 고정형 \`HeroSequenceCanvas\`를 신규 구축하여 \`motion/react\`의 \`useScroll\`과 \`useSpring\`으로 휠 제어 물리 엔진 구현.
2. **디자인 토큰 재정의**: \`tailwind.config.js\`에 애플 스타일 타이포그래피(text-6xl, leading-tight, tracking-tight) 및 전용 브랜드 색상(cobil-600) 세팅 완비.
3. **Bento Grid 및 CTA 전환**: 텍스트 나열을 버리고 지그재그형 벤토 그리드 적용. 맨 마지막 CTA(무료 시작) 도달 시 다크 모드로 강제 트랜지션되어 시선을 집중시키는 구조로 전면 개편 완료.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]
`; 
if (!content.includes('메인 랜딩 페이지 전면 개편')) { 
  content = content.replace(/🔗 \*\*Related\*\*.*$/, summary); 
  fs.writeFileSync(path, content); 
  console.log('Appended to 00_대시보드.md'); 
} else { 
  console.log('Already appended'); 
}
