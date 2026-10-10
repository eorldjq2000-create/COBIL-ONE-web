import { describe, it, expect } from 'vitest';
import { checkUploadSafety } from './uploadSafety';
import {
  create1PagePdf,
  create100PagePdf,
  create101PageObjStmPdf,
  createEscapedOpenActionPdf,
  createObjStmJsPdf,
  createIncrementalAttachmentPdf,
  createTruncatedPdf,
  createCorruptedXrefPdf,
  createOwnerEncryptedPdf,
  create1x1Png,
  createPngDimensions,
  createJpegDimensions,
  createDisguisedPngPdf,
} from './testing/pdfFixtures';

describe('checkUploadSafety', () => {
  it('accepts normal 1-page PDF and returns correct pageCount', async () => {
    const res = await checkUploadSafety({
      bytes: create1PagePdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: true, kind: 'pdf', pageCount: 1 });
  });

  it('accepts normal 100-page PDF and returns correct pageCount', async () => {
    const res = await checkUploadSafety({
      bytes: create100PagePdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: true, kind: 'pdf', pageCount: 100 });
  });

  it('rejects PDF exceeding 100 pages hidden in object stream with TOO_MANY_PAGES', async () => {
    const res = await checkUploadSafety({
      bytes: create101PageObjStmPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'TOO_MANY_PAGES' });
  });

  it('rejects PDF without %%EOF in final 1024 bytes with PDF_CORRUPT', async () => {
    const res = await checkUploadSafety({
      bytes: createTruncatedPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'PDF_CORRUPT' });
  });

  it('rejects structurally corrupted PDF with PDF_CORRUPT', async () => {
    const res = await checkUploadSafety({
      bytes: createCorruptedXrefPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'PDF_CORRUPT' });
  });

  it('rejects encrypted PDF with PDF_ENCRYPTED', async () => {
    const res = await checkUploadSafety({
      bytes: createOwnerEncryptedPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'PDF_ENCRYPTED' });
  });

  it('rejects PDF with hex-escaped /J#61vaScript OpenAction with PDF_UNSAFE', async () => {
    const res = await checkUploadSafety({
      bytes: createEscapedOpenActionPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'PDF_UNSAFE' });
  });

  it('rejects PDF with JavaScript NameTree in object stream with PDF_UNSAFE', async () => {
    const res = await checkUploadSafety({
      bytes: createObjStmJsPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'PDF_UNSAFE' });
  });

  it('rejects PDF with incremental update attachment with PDF_UNSAFE', async () => {
    const res = await checkUploadSafety({
      bytes: createIncrementalAttachmentPdf(),
      declaredMime: 'application/pdf',
    });
    expect(res).toEqual({ ok: false, code: 'PDF_UNSAFE' });
  });

  it('accepts valid 1x1 PNG with pageCount 1', async () => {
    const res = await checkUploadSafety({
      bytes: create1x1Png(),
      declaredMime: 'image/png',
    });
    expect(res).toEqual({ ok: true, kind: 'png', pageCount: 1 });
  });

  it('accepts valid JPEG with pageCount 1', async () => {
    const res = await checkUploadSafety({
      bytes: createJpegDimensions(800, 600),
      declaredMime: 'image/jpeg',
    });
    expect(res).toEqual({ ok: true, kind: 'jpeg', pageCount: 1 });
  });

  it('rejects PNG exceeding 60,000,000 pixels with IMAGE_TOO_LARGE', async () => {
    const res = await checkUploadSafety({
      bytes: createPngDimensions(8000, 8000),
      declaredMime: 'image/png',
    });
    expect(res).toEqual({ ok: false, code: 'IMAGE_TOO_LARGE' });
  });

  it('rejects JPEG exceeding 60,000,000 pixels with IMAGE_TOO_LARGE', async () => {
    const res = await checkUploadSafety({
      bytes: createJpegDimensions(9000, 7000),
      declaredMime: 'image/jpeg',
    });
    expect(res).toEqual({ ok: false, code: 'IMAGE_TOO_LARGE' });
  });

  it('tests pixel boundary at exactly 60,000,000 and 60,000,001', async () => {
    const exactPng = await checkUploadSafety({
      bytes: createPngDimensions(10000, 6000),
      declaredMime: 'image/png',
    });
    expect(exactPng).toEqual({ ok: true, kind: 'png', pageCount: 1 });

    const overPng = await checkUploadSafety({
      bytes: createPngDimensions(10000, 6001),
      declaredMime: 'image/png',
    });
    expect(overPng).toEqual({ ok: false, code: 'IMAGE_TOO_LARGE' });

    const exactJpeg = await checkUploadSafety({
      bytes: createJpegDimensions(10000, 6000),
      declaredMime: 'image/jpeg',
    });
    expect(exactJpeg).toEqual({ ok: true, kind: 'jpeg', pageCount: 1 });

    const overJpeg = await checkUploadSafety({
      bytes: createJpegDimensions(10000, 6001),
      declaredMime: 'image/jpeg',
    });
    expect(overJpeg).toEqual({ ok: false, code: 'IMAGE_TOO_LARGE' });
  });

  it('rejects disguised image containing %PDF- with TYPE_MISMATCH', async () => {
    const res = await checkUploadSafety({
      bytes: createDisguisedPngPdf(),
      declaredMime: 'image/png',
    });
    expect(res).toEqual({ ok: false, code: 'TYPE_MISMATCH' });
  });

  it('rejects mismatched declaredMime with TYPE_MISMATCH', async () => {
    const pdfAsPng = await checkUploadSafety({
      bytes: create1PagePdf(),
      declaredMime: 'image/png',
    });
    expect(pdfAsPng).toEqual({ ok: false, code: 'TYPE_MISMATCH' });

    const pngAsPdf = await checkUploadSafety({
      bytes: create1x1Png(),
      declaredMime: 'application/pdf',
    });
    expect(pngAsPdf).toEqual({ ok: false, code: 'TYPE_MISMATCH' });
  });
});
