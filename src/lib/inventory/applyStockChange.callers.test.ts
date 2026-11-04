import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import * as applyStockModule from './applyStockChange';
import { LOT_PURPOSES } from './lots/lotPurpose';

function scanTsFiles(dir: string): string[] {
  let results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const item of list) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      if (item !== 'node_modules' && item !== '.next') {
        results = results.concat(scanTsFiles(fullPath));
      }
    } else if ((item.endsWith('.ts') || item.endsWith('.tsx')) && !item.includes('.test.')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('applyStockChange.callers (호출처 및 목적 고정 테스트)', () => {
  const rootDir = path.resolve(__dirname, '../../../');
  const srcDir = path.join(rootDir, 'src');
  const allFiles = scanTsFiles(srcDir);

  const EXPECTED_CALLERS: Record<string, number> = {
    'src/app/api/inventory/items/route.ts': 1,
    'src/app/api/inventory/stock-adjust/route.ts': 1,
    'src/app/api/inventory/transactions/route.ts': 1,
    'src/app/api/production/complete/executeProductionComplete.ts': 3,
    'src/app/api/production/return/route.ts': 2,
    'src/app/api/warehouse/barcode/route.ts': 1,
    'src/app/api/warehouse/branch-transfer/route.ts': 3,
    'src/lib/logistics/executeShipment.parts.ts': 1,
    'src/lib/scm/autoGoodsReceipt.ts': 1,
    'src/services/inventory/excelImportCommit.ts': 2,
    'src/services/inventory/itemUpdate.ts': 1,
    'src/services/production/subcontract/issueService.ts': 3,
    'src/services/production/subcontract/receiveService.parts.ts': 3,
    'src/services/sales/salesReturn.ts': 1,
    'src/services/scm/scm-actions/inventory-audits.ts': 1,
    'src/services/scm/scm-actions/quality.ts': 1,
    'src/services/scm/scm-actions/shipmentsInboundStock.ts': 2,
    'src/services/service/ticketPartsService.ts': 1,
    'src/services/trade/imports/importReceiveService.ts': 1,
  };

  it('src/ 전체의 applyStockChangeInTx( 호출 수를 파일별로 owns_source 목록과 대조 (정확히 30곳)', () => {
    const actualCallers: Record<string, number> = {};
    let totalCalls = 0;

    for (const file of allFiles) {
      const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
      if (relPath === 'src/lib/inventory/applyStockChange.ts') continue;

      const content = fs.readFileSync(file, 'utf8');
      const matches = content.match(/applyStockChangeInTx\s*\(/g);
      if (matches && matches.length > 0) {
        actualCallers[relPath] = matches.length;
        totalCalls += matches.length;
      }
    }

    expect(actualCallers).toEqual(EXPECTED_CALLERS);
    expect(totalCalls).toBe(30);
  });

  it('감소 경로 파일의 item: 인자에 부분 객체 리터럴({ safety_stock, { moving_average_cost 로 시작) 0건', () => {
    const REDUCTION_FILES = [
      'src/app/api/inventory/stock-adjust/route.ts',
      'src/app/api/inventory/transactions/route.ts',
      'src/app/api/production/complete/executeProductionComplete.ts',
      'src/app/api/warehouse/barcode/route.ts',
      'src/app/api/warehouse/branch-transfer/route.ts',
      'src/lib/logistics/executeShipment.parts.ts',
      'src/services/inventory/itemUpdate.ts',
      'src/services/scm/scm-actions/inventory-audits.ts',
      'src/services/scm/scm-actions/quality.ts',
    ];

    const forbiddenLiteralRegex = /item:\s*\{\s*(safety_stock|moving_average_cost)\b/;

    for (const relPath of REDUCTION_FILES) {
      const fullPath = path.join(rootDir, relPath);
      const content = fs.readFileSync(fullPath, 'utf8');
      expect(content).not.toMatch(forbiddenLiteralRegex);
    }
  });

  it('lot_remaining_qty 를 쓰는 파일이 applyStockChange.ts 및 lots/ 외 0건', () => {
    const writeRegex = /lot_remaining_qty\s*[:=]/;

    for (const file of allFiles) {
      const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
      if (relPath === 'src/lib/inventory/applyStockChange.ts' || relPath.startsWith('src/lib/inventory/lots/')) {
        continue;
      }
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(writeRegex);
    }
  });

  it('⑥ lot_counter_mismatch 에 false 를 대입하는 코드가 lots/lotGuard.ts 외 0건', () => {
    const falseAssignRegex = /lot_counter_mismatch\s*[:=]\s*false\b/;

    for (const file of allFiles) {
      const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
      if (relPath === 'src/lib/inventory/lots/lotGuard.ts') {
        continue;
      }
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(falseAssignRegex);
    }
  });

  it('감소 경로의 lotPurpose: 인자는 §4 표의 고정 리터럴만 사용', () => {
    const lotPurposeRegex = /lotPurpose:\s*['"]([^'"]+)['"]/g;

    for (const file of allFiles) {
      const content = fs.readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = lotPurposeRegex.exec(content)) !== null) {
        const purpose = match[1];
        expect((LOT_PURPOSES as readonly string[]).includes(purpose)).toBe(true);
      }
    }
  });

  it('writeLotChangesInTx 가 export 되지 않아야 함', () => {
    expect('writeLotChangesInTx' in applyStockModule).toBe(false);

    const applyStockPath = path.join(srcDir, 'lib/inventory/applyStockChange.ts');
    const content = fs.readFileSync(applyStockPath, 'utf8');
    expect(content).not.toMatch(/export\s+(async\s+)?function\s+writeLotChangesInTx\b/);
    expect(content).not.toMatch(/export\s*\{[^}]*\bwriteLotChangesInTx\b/);
  });
});
