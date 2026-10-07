import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { ISOLATED_COLLECTIONS } from './docBranch';

describe('isolatedCollections - firestore.rules 격리 컬렉션 일치성 검증', () => {
  it('ISOLATED_COLLECTIONS는 26개 컬렉션으로 구성되고 정렬되어 있다', () => {
    expect(ISOLATED_COLLECTIONS).toHaveLength(26);
    const sortedCopy = [...ISOLATED_COLLECTIONS].sort();
    expect([...ISOLATED_COLLECTIONS]).toEqual(sortedCopy);
  });

  it('firestore.rules의 Companies 바로 아래 match 중 hasBranchAccess 또는 canSeeBranchDoc 를 쓰는 컬렉션 집합과 완벽히 일치한다', () => {
    const rulesPath = path.resolve(__dirname, '../../../firestore.rules');
    const content = fs.readFileSync(rulesPath, 'utf8');

    const compMatchIdx = content.indexOf('match /Companies/{companyCode}');
    expect(compMatchIdx).toBeGreaterThan(0);
    const compContent = content.slice(compMatchIdx);

    const extracted = new Set<string>();
    let depth = 0;
    let currentTopCollection: string | null = null;

    const lines = compContent.split('\n');
    for (const line of lines) {
      const matchDirect = line.match(/^\s*match\s+\/([a-zA-Z0-9_]+)\/\{[a-zA-Z0-9_]+\}\s*\{/);
      const openCount = (line.match(/\{/g) || []).length;
      const closeCount = (line.match(/\}/g) || []).length;

      if (depth === 1 && matchDirect) {
        currentTopCollection = matchDirect[1];
      }

      depth += openCount - closeCount;

      if (currentTopCollection) {
        if (line.includes('hasBranchAccess(') || line.includes('canSeeBranchDoc(')) {
          extracted.add(currentTopCollection);
        }
      }

      if (depth <= 1) {
        currentTopCollection = null;
      }
    }

    const extractedSorted = Array.from(extracted).sort();
    expect(extractedSorted).toEqual([...ISOLATED_COLLECTIONS].sort());
  });
});
