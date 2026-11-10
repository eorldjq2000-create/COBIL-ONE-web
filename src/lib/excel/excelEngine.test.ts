import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadExcelJsEngine } from './excelEngine';
// 실제 엔진은 수집 단계에서 로드한다. 로더와 Workbook 동작은 그대로 검증한다.
import ExcelJsModule from 'exceljs';

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

describe('loadExcelJsEngine', () => {
  let headChildren: any[] = [];
  let mockDocument: any;
  let mockWindow: any;

  beforeEach(() => {
    vi.clearAllMocks();
    headChildren = [];
    mockDocument = {
      head: {
        appendChild: vi.fn((node: any) => headChildren.push(node)),
        children: headChildren,
        querySelectorAll: vi.fn((sel: string) => {
          if (sel === 'script') {
            return headChildren.filter((n) => n?.tagName?.toLowerCase() === 'script');
          }
          return [];
        }),
      },
      createElement: vi.fn((tag: string) => ({ tagName: tag.toUpperCase() })),
    };
    mockWindow = {
      document: mockDocument,
    };
    vi.stubGlobal('window', mockWindow);
    vi.stubGlobal('document', mockDocument);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns ExcelJS namespace with Workbook constructor and does not inject script to document.head', async () => {
    const started = performance.now();
    const ExcelJS = await loadExcelJsEngine('test-toast');
    if (process.env.CX_FLAKY_PROFILE) console.info(`CX_PROFILE excel load=${(performance.now() - started).toFixed(1)}ms`);
    expect(ExcelJS).toBeDefined();
    expect(typeof ExcelJS.Workbook).toBe('function');
    expect(ExcelJS).toBe(ExcelJsModule);

    const workbook = new ExcelJS.Workbook();
    expect(workbook).toBeDefined();
    const sheet = workbook.addWorksheet('TestSheet');
    expect(sheet.name).toBe('TestSheet');

    expect(mockDocument.head.appendChild).not.toHaveBeenCalled();
    const scripts = mockDocument.head.querySelectorAll('script');
    expect(scripts.length).toBe(0);
  }, 15000);

  it('returns null when running in server environment without window', async () => {
    vi.stubGlobal('window', undefined);
    const result = await loadExcelJsEngine('server-toast');
    expect(result).toBeNull();
  });

  it('reuses existing window.ExcelJS if already loaded', async () => {
    const ExcelJS1 = await loadExcelJsEngine('first-load');
    const ExcelJS2 = await loadExcelJsEngine('second-load');
    expect(ExcelJS1).toBe(ExcelJS2);
  });
});
