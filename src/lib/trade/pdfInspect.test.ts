import { describe, it, expect } from 'vitest';
import { inspectPdf } from './pdfInspect';
import {
  create1PagePdf,
  create101PageObjStmPdf,
  createEscapedOpenActionPdf,
  createObjStmJsPdf,
  createIncrementalAttachmentPdf,
  createDestOnlyOpenActionPdf,
  createCorruptedXrefPdf,
  createOwnerEncryptedPdf,
} from './testing/pdfFixtures';

describe('inspectPdf', () => {
  it('parses normal 1-page PDF correctly', async () => {
    const res = await inspectPdf(create1PagePdf());
    expect(res).toEqual({
      ok: true,
      numPages: 1,
      encrypted: false,
      hasOpenAction: false,
      hasJsActions: false,
      attachmentCount: 0,
      pagesWithJs: 0,
    });
  });

  it('detects 101 pages hidden inside an object stream', async () => {
    const res = await inspectPdf(create101PageObjStmPdf());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.numPages).toBe(101);
  });

  it('detects hex-escaped /J#61vaScript OpenAction', async () => {
    const res = await inspectPdf(createEscapedOpenActionPdf());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.hasOpenAction).toBe(true);
      expect(res.hasJsActions).toBe(true);
    }
  });

  it('detects JavaScript NameTree inside object stream', async () => {
    const res = await inspectPdf(createObjStmJsPdf());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.hasJsActions).toBe(true);
  });

  it('detects incremental update attachments', async () => {
    const res = await inspectPdf(createIncrementalAttachmentPdf());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.attachmentCount).toBe(1);
  });

  it('allows destination-only OpenAction without flagging as unsafe', async () => {
    const res = await inspectPdf(createDestOnlyOpenActionPdf());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.hasOpenAction).toBe(false);
  });

  it('detects owner-password encryption without crashing', async () => {
    const res = await inspectPdf(createOwnerEncryptedPdf());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.encrypted).toBe(true);
  });

  it('returns PDF_CORRUPT on broken xref and does not leak raw error message', async () => {
    const res = await inspectPdf(createCorruptedXrefPdf());
    expect(res).toEqual({ ok: false, code: 'PDF_CORRUPT' });
    expect((res as { message?: string }).message).toBeUndefined();
  });

  it('preserves caller byte buffer without detachment or modification', async () => {
    const bytes = create1PagePdf();
    const originalLen = bytes.byteLength;
    const res = await inspectPdf(bytes);
    expect(res.ok).toBe(true);
    expect(bytes.byteLength).toBe(originalLen);
    expect(bytes.length).toBe(originalLen);
  });
});
