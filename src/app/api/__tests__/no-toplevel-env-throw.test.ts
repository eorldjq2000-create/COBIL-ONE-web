import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function findRouteFiles(dir: string): string[] {
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') {
        results.push(...findRouteFiles(fullPath));
      }
    } else if (entry.isFile() && entry.name === 'route.ts') {
      results.push(fullPath);
    }
  }
  return results;
}

function findTopLevelThrows(filePath: string): string[] {
  const content = fs.readFileSync(filePath, 'utf-8');
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true
  );

  const violations: string[] = [];

  function isInsideFunctionOrClass(node: ts.Node): boolean {
    let current = node.parent;
    while (current) {
      if (
        ts.isFunctionDeclaration(current) ||
        ts.isFunctionExpression(current) ||
        ts.isArrowFunction(current) ||
        ts.isMethodDeclaration(current) ||
        ts.isClassDeclaration(current) ||
        ts.isGetAccessor(current) ||
        ts.isSetAccessor(current)
      ) {
        return true;
      }
      current = current.parent;
    }
    return false;
  }

  function checkNode(node: ts.Node) {
    if (ts.isThrowStatement(node) && !isInsideFunctionOrClass(node)) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart());
      const relPath = path.relative(process.cwd(), filePath).replace(/\\/g, '/');
      violations.push(`${relPath}:${line + 1} - 모듈 최상위 throw`);
    }
    ts.forEachChild(node, checkNode);
  }

  checkNode(sourceFile);
  return violations;
}

describe('모듈 최상위 환경변수 검사 및 throw 방지 (no-toplevel-env-throw)', () => {
  const apiDir = path.resolve(process.cwd(), 'src/app/api');
  const routeFiles = findRouteFiles(apiDir);

  it('src/app/api 아래 모든 route.ts 는 모듈 최상위(함수 밖)에서 throw 하지 않아야 한다', () => {
    const allViolations: string[] = [];

    for (const file of routeFiles) {
      const violations = findTopLevelThrows(file);
      if (violations.length > 0) {
        allViolations.push(...violations);
      }
    }

    expect(
      allViolations,
      `모듈 로드 시점에 throw 하여 Next.js 빌드 수집을 실패시키는 route.ts 가 발견되었습니다:\n${allViolations.join('\n')}`
    ).toEqual([]);
  });
});
