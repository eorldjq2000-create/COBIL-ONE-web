import { describe, it, expect } from 'vitest';
import {
  MAX_KORDOC_BYTES,
  renderMarkdownTemplate,
  parseKoreanDocument,
  exportMarkdownToHwpx,
  sanitizeExportFilename,
  buildHwpxContentDisposition,
} from '../index';

describe('kordoc wrapper', () => {
  it('enforces 20MB max file size limit', () => {
    expect(MAX_KORDOC_BYTES).toBe(20 * 1024 * 1024);
  });

  it('rejects empty buffer', async () => {
    const res = await parseKoreanDocument(Buffer.alloc(0), { filename: 'empty.hwpx' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('EMPTY_INPUT');
    }
  });

  it('rejects buffer exceeding 20MB', async () => {
    const oversized = Buffer.alloc(MAX_KORDOC_BYTES + 1);
    oversized[0] = 0x50;
    oversized[1] = 0x4b;
    oversized[2] = 0x03;
    oversized[3] = 0x04;
    const res = await parseKoreanDocument(oversized, { filename: 'big.hwpx' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('FILE_TOO_LARGE');
    }
  });

  it('rejects unsupported file extensions', async () => {
    const zipBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
    const res = await parseKoreanDocument(zipBuf, { filename: 'malware.exe' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('INVALID_EXTENSION');
    }
  });

  it('rejects .hwp without OLE2 magic bytes D0 CF 11 E0', async () => {
    const fakeHwp = Buffer.from('not-an-ole2-hwp-file', 'utf8');
    const res = await parseKoreanDocument(fakeHwp, { filename: 'doc.hwp' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('INVALID_MAGIC_BYTES');
    }
  });

  it('rejects .hwpx without ZIP magic bytes 50 4B 03 04', async () => {
    const fakeHwpx = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00]);
    const res = await parseKoreanDocument(fakeHwpx, { filename: 'doc.hwpx' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('INVALID_MAGIC_BYTES');
    }
  });

  it('renders {{key}} template placeholders safely without regex pitfalls', () => {
    const template = '수신: {{company.name}} / 금액: {{amount}} / 미지정: {{unknown}}';
    const rendered = renderMarkdownTemplate(template, {
      'company.name': '주식회사 코빌 ($&)',
      amount: '1,500,000원',
    });
    expect(rendered).toBe('수신: 주식회사 코빌 ($&) / 금액: 1,500,000원 / 미지정: {{unknown}}');
  });

  it('exports markdown to hwpx buffer and parses it back', async () => {
    const md = '# 업무 보고서\n\n- 항목 1: 정상 처리\n- 금액: 100,000원';
    const hwpxBuffer = await exportMarkdownToHwpx(md, { preset: 'report' });
    expect(Buffer.isBuffer(hwpxBuffer)).toBe(true);
    expect(hwpxBuffer.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));

    const parsed = await parseKoreanDocument(hwpxBuffer, { filename: 'report.hwpx' });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.fileType).toBe('hwpx');
      expect(parsed.markdown).toContain('업무 보고서');
      expect(Array.isArray(parsed.blocks)).toBe(true);
      expect(parsed.blocks.length).toBeGreaterThan(0);
    }
  });

  it('sanitizes filenames and builds RFC 5987 Content-Disposition', () => {
    expect(sanitizeExportFilename('../../evil"\r\n/file')).toBe('file.hwpx');
    expect(sanitizeExportFilename('공문서 2026')).toBe('공문서 2026.hwpx');
    const header = buildHwpxContentDisposition('공문서 "테스트"\r\n2026.hwpx');
    expect(header).not.toContain('\r');
    expect(header).not.toContain('\n');
    expect(header).toContain('attachment;');
    expect(header).toContain("filename*=UTF-8''");
  });
});
