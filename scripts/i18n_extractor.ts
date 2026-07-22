import { Project, SyntaxKind, JsxText, JsxExpression, StringLiteral } from 'ts-morph';
import * as fs from 'fs';
import * as path from 'path';

const project = new Project({
  tsConfigFilePath: 'tsconfig.json',
});

// 한국어 판별 정규식
const KOREAN_REGEX = /[가-힣]/;

// 추출할 텍스트 딕셔너리
const koDict: Record<string, string> = {};

function processFile(filePath: string) {
  const sourceFile = project.addSourceFileAtPath(filePath);
  if (!sourceFile) return;

  // JSXText 추출 (예: <div>한국어</div>)
  const jsxTexts = sourceFile.getDescendantsOfKind(SyntaxKind.JsxText);
  jsxTexts.forEach(node => {
    const text = node.getLiteralText().trim();
    if (text && KOREAN_REGEX.test(text)) {
      // 텍스트 정제 (줄바꿈 및 다중 공백 제거)
      const cleanText = text.replace(/\s+/g, ' ');
      koDict[cleanText] = cleanText;
    }
  });

  // JSX 속성 내 문자열 추출 (예: placeholder="한국어")
  const stringLiterals = sourceFile.getDescendantsOfKind(SyntaxKind.StringLiteral);
  stringLiterals.forEach(node => {
    // 부모가 JsxAttribute 인지 확인
    const parent = node.getParent();
    if (parent && parent.getKind() === SyntaxKind.JsxAttribute) {
      const text = node.getLiteralValue().trim();
      if (text && KOREAN_REGEX.test(text)) {
        const cleanText = text.replace(/\s+/g, ' ');
        koDict[cleanText] = cleanText;
      }
    }
  });

  // JSXExpression 내 문자열 추출 (예: title={'한국어'})
  const jsxExpressions = sourceFile.getDescendantsOfKind(SyntaxKind.JsxExpression);
  jsxExpressions.forEach(node => {
    const innerStrings = node.getDescendantsOfKind(SyntaxKind.StringLiteral);
    innerStrings.forEach(inner => {
      const text = inner.getLiteralValue().trim();
      if (text && KOREAN_REGEX.test(text)) {
        const cleanText = text.replace(/\s+/g, ' ');
        koDict[cleanText] = cleanText;
      }
    });
  });
}

function scanDirectory(dir: string) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      scanDirectory(fullPath);
    } else if (fullPath.endsWith('.tsx')) {
      processFile(fullPath);
    }
  }
}

console.log('Scanning directories...');
scanDirectory(path.join(process.cwd(), 'src/app'));
scanDirectory(path.join(process.cwd(), 'src/components'));

console.log(`Found ${Object.keys(koDict).length} unique Korean texts.`);
fs.writeFileSync(path.join(process.cwd(), 'ko_extracted.json'), JSON.stringify(koDict, null, 2), 'utf8');
console.log('Saved to ko_extracted.json');
