import { Project, SyntaxKind, Node, FunctionDeclaration, ArrowFunction, FunctionExpression, Block } from 'ts-morph';
import * as fs from 'fs';
import * as path from 'path';

const project = new Project({
  tsConfigFilePath: 'tsconfig.json',
});

const KOREAN_REGEX = /[가-힣]/;

function processFile(filePath: string) {
  const sourceFile = project.addSourceFileAtPath(filePath);
  if (!sourceFile) return;

  let modified = false;
  const componentsToInject = new Set<Node>();

  const recordComponent = (node: Node) => {
    // Find the closest ancestor that is a valid React Component (starts with uppercase) or default export
    const parentFunction = node.getFirstAncestor(
      ancestor => {
        if (ancestor.getKind() === SyntaxKind.FunctionDeclaration) {
          const fn = ancestor as FunctionDeclaration;
          const name = fn.getName();
          return (name && /^[A-Z]/.test(name)) || fn.isDefaultExport();
        }
        if (ancestor.getKind() === SyntaxKind.VariableDeclaration) {
          const name = (ancestor as any).getName();
          return name && /^[A-Z]/.test(name);
        }
        return false;
      }
    );
    if (parentFunction) {
      if (parentFunction.getKind() === SyntaxKind.VariableDeclaration) {
        // Variable declaration holds the arrow function, so we need the arrow function itself
        const initializer = (parentFunction as any).getInitializer();
        if (initializer && initializer.isKind(SyntaxKind.ArrowFunction)) {
          componentsToInject.add(initializer);
        }
      } else {
        componentsToInject.add(parentFunction);
      }
    }
  };

  // 1. JSXText (예: <div>한국어</div>)
  const jsxTexts = sourceFile.getDescendantsOfKind(SyntaxKind.JsxText);
  jsxTexts.forEach(node => {
    const text = node.getLiteralText().trim();
    if (text && KOREAN_REGEX.test(text)) {
      const cleanText = text.replace(/\s+/g, ' ');
      const escapedText = cleanText.replace(/'/g, "\\'");
      recordComponent(node);
      node.replaceWithText(`{t('${escapedText}')}`);
      modified = true;
    }
  });

  // 2. StringLiteral 속성 (예: placeholder="한국어")
  const stringLiterals = sourceFile.getDescendantsOfKind(SyntaxKind.StringLiteral);
  stringLiterals.forEach(node => {
    const parent = node.getParent();
    if (parent && parent.getKind() === SyntaxKind.JsxAttribute) {
      const text = node.getLiteralValue().trim();
      if (text && KOREAN_REGEX.test(text)) {
        const cleanText = text.replace(/\s+/g, ' ');
        const escapedText = cleanText.replace(/'/g, "\\'");
        recordComponent(node);
        node.replaceWithText(`{t('${escapedText}')}`);
        modified = true;
      }
    }
  });

  // 3. 기존에 이미 t()가 사용된 곳도 컴포넌트로 인식하도록 추가
  const callExpressions = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);
  callExpressions.forEach(node => {
    if (node.getExpression().getText() === 't') {
      recordComponent(node);
      modified = true; // force injection block
    }
  });

  if (modified) {
    // 3. 컴포넌트 내부에 const { t } = useLanguage(); 주입
    componentsToInject.forEach(comp => {
      let body: Node | undefined;
      
      if (comp.isKind(SyntaxKind.FunctionDeclaration) || comp.isKind(SyntaxKind.FunctionExpression)) {
        body = comp.getBody();
      } else if (comp.isKind(SyntaxKind.ArrowFunction)) {
        const arrowComp = comp as ArrowFunction;
        body = arrowComp.getBody();
        // Arrow function without block body (e.g. () => <div/>) Needs to be converted to block body
        if (body && !body.isKind(SyntaxKind.Block)) {
          const bodyText = body.getText();
          const parameters = arrowComp.getParameters().map(p => p.getText()).join(', ');
          const isAsync = arrowComp.isAsync() ? 'async ' : '';
          arrowComp.replaceWithText(`${isAsync}(${parameters}) => {\n  const { t } = useLanguage();\n  return ${bodyText};\n}`);
          return;
        }
      }

      if (body && body.isKind(SyntaxKind.Block)) {
        const block = body as Block;
        // Check if top-level variable statement directly calls useLanguage (ignoring inner nested functions)
        const hasUseLanguageDirectly = block.getStatements().some(stmt => {
          return stmt.isKind(SyntaxKind.VariableStatement) && stmt.getText().includes('useLanguage()');
        });
        if (!hasUseLanguageDirectly) {
          block.insertStatements(0, 'const { t } = useLanguage();');
        }
      }
    });

    // 4. import 문 추가
    const imports = sourceFile.getImportDeclarations();
    let hasUseLanguage = imports.some(imp => imp.getModuleSpecifierValue() === '@/contexts/LanguageContext');
    
    if (!hasUseLanguage) {
      sourceFile.addImportDeclaration({
        namedImports: ['useLanguage'],
        moduleSpecifier: '@/contexts/LanguageContext',
      });
    }

    sourceFile.saveSync();
    console.log(`✅ Injected i18n into: ${filePath}`);
  }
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

console.log('Injecting {t()} into components...');
scanDirectory(path.join(process.cwd(), 'src/app'));
scanDirectory(path.join(process.cwd(), 'src/components'));

console.log('Done injecting.');
