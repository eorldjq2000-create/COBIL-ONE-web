import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportElementToPdf } from './exportElementToPdf';

interface MockElement {
  style: { overflow: string; maxHeight: string };
  dataset: Record<string, string>;
  parentElement: MockElement | null;
}

function createMockElement(
  style: { overflow: string; maxHeight: string },
  dataset: Record<string, string> = {}
): MockElement {
  return {
    style: { ...style },
    dataset: { ...dataset },
    parentElement: null,
  };
}

const mockSave = vi.fn();
const mockAddPage = vi.fn();
const mockAddImage = vi.fn();

vi.mock('jspdf', () => {
  return {
    jsPDF: class {
      save = mockSave;
      addPage = mockAddPage;
      addImage = mockAddImage;
    },
  };
});

let capturedStyles: Array<{ overflow: string; maxHeight: string }> = [];

const mockCanvas = {
  width: 1000,
  height: 1000,
  getContext: vi.fn().mockReturnValue({
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  }),
  toDataURL: vi.fn().mockReturnValue('data:image/png;base64,mock'),
};

vi.mock('html2canvas', () => ({
  default: vi.fn().mockImplementation((el: MockElement) => {
    capturedStyles = [];
    let curr: MockElement | null = el;
    while (curr) {
      capturedStyles.push({
        overflow: curr.style.overflow,
        maxHeight: curr.style.maxHeight,
      });
      curr = curr.parentElement;
    }
    return Promise.resolve(mockCanvas);
  }),
}));

describe('exportElementToPdf - expand & restore inline styles', () => {
  let parentEl: MockElement;
  let childEl: MockElement;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedStyles = [];

    const fakeDocument = {
      createElement: vi.fn().mockReturnValue(mockCanvas),
      fonts: { ready: Promise.resolve() },
    };
    Object.defineProperty(globalThis, 'document', {
      value: fakeDocument,
      writable: true,
      configurable: true,
    });

    parentEl = createMockElement({ overflow: 'hidden', maxHeight: '85vh' });
    childEl = createMockElement({ overflow: 'auto', maxHeight: '500px' });
    childEl.parentElement = parentEl;
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'document', {
      value: originalDocument,
      writable: true,
      configurable: true,
    });
  });

  it('data-pdf-expand가 true일 때 캡처 중 조상과 자신의 overflow/maxHeight가 visible/none으로 바뀌고 finally에서 복원된다', async () => {
    childEl.dataset.pdfExpand = 'true';

    await exportElementToPdf(childEl as unknown as HTMLElement, 'test_expand');

    // 캡처 시점에 자식과 부모 모두 'visible' / 'none'으로 변경되었는지 확인
    expect(capturedStyles.length).toBeGreaterThanOrEqual(2);
    for (const style of capturedStyles) {
      expect(style.overflow).toBe('visible');
      expect(style.maxHeight).toBe('none');
    }

    // 캡처 종료 후 원래 인라인 스타일로 복원되었는지 확인
    expect(childEl.style.overflow).toBe('auto');
    expect(childEl.style.maxHeight).toBe('500px');
    expect(parentEl.style.overflow).toBe('hidden');
    expect(parentEl.style.maxHeight).toBe('85vh');
    expect(mockSave).toHaveBeenCalledWith('test_expand.pdf');
  });

  it('캡처 도중 에러가 발생해도 finally 블록에서 원래 스타일이 복원된다', async () => {
    childEl.dataset.pdfExpand = 'true';

    const html2canvasModule = await import('html2canvas');
    const mockH2c = html2canvasModule.default as unknown as ReturnType<typeof vi.fn>;
    mockH2c.mockRejectedValueOnce(new Error('Canvas capture failure'));

    await expect(
      exportElementToPdf(childEl as unknown as HTMLElement, 'test_fail')
    ).rejects.toThrow('Canvas capture failure');

    expect(childEl.style.overflow).toBe('auto');
    expect(childEl.style.maxHeight).toBe('500px');
    expect(parentEl.style.overflow).toBe('hidden');
    expect(parentEl.style.maxHeight).toBe('85vh');
  });

  it('data-pdf-expand가 없으면 인라인 스타일을 변경하지 않는다', async () => {
    await exportElementToPdf(childEl as unknown as HTMLElement, 'test_no_expand');

    expect(capturedStyles.length).toBeGreaterThanOrEqual(2);
    // 캡처 중에도 원래 스타일 유지
    expect(capturedStyles[0].overflow).toBe('auto');
    expect(capturedStyles[0].maxHeight).toBe('500px');
    expect(capturedStyles[1].overflow).toBe('hidden');
    expect(capturedStyles[1].maxHeight).toBe('85vh');

    expect(childEl.style.overflow).toBe('auto');
    expect(parentEl.style.overflow).toBe('hidden');
  });
});
