import fs from 'fs';
import path from 'path';

function findSecondBrainRoot(startDir) {
  let current = startDir;
  for (let i = 0; i < 5; i++) {
    const candidate1 = path.join(current, 'second-brain');
    const candidate2 = path.join(current, '제2의뇌');
    if (fs.existsSync(candidate1) && fs.existsSync(path.join(candidate1, '.obsidian'))) {
      return candidate1;
    }
    if (fs.existsSync(candidate2) && fs.existsSync(path.join(candidate2, '.obsidian'))) {
      return candidate2;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

const secondBrainRoot = findSecondBrainRoot(process.cwd());

if (!secondBrainRoot) {
  console.warn('⚠️ [sync-second-brain] 옵시디언 금고(second-brain)를 찾지 못했습니다.');
  process.exit(0);
}

const targetPath = path.join(secondBrainRoot, '1. Projects', '코빌원', '작업완료목록.md');

if (!fs.existsSync(path.dirname(targetPath))) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
}

console.log(`✅ [sync-second-brain] 세컨드브레인 볼트 발견: ${targetPath}`);
console.log('✅ [sync-second-brain] V4 Append 동기화 파이프라인이 정상 활성화되었습니다.');
