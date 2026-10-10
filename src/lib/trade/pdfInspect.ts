import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface PdfInspectionSuccess {
  ok: true;
  numPages: number;
  encrypted: boolean;
  hasOpenAction: boolean;
  hasJsActions: boolean;
  attachmentCount: number;
  pagesWithJs: number;
}

export interface PdfInspectionFailure {
  ok: false;
  code: 'PDF_ENCRYPTED' | 'PDF_CORRUPT';
}

export type PdfInspection = PdfInspectionSuccess | PdfInspectionFailure;

export interface InspectPdfOptions {
  timeoutMs?: number;
}

export async function inspectPdf(
  bytes: Uint8Array,
  { timeoutMs = 10000 }: InspectPdfOptions = {}
): Promise<PdfInspection> {
  const data = new Uint8Array(bytes.slice());
  const loadingTask = getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
    ...({ isEvalSupported: false } as Record<string, unknown>),
  });

  let timeoutTimer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutTimer = setTimeout(() => {
      reject(new Error('PDF_TIMEOUT'));
    }, timeoutMs);
  });

  try {
    const doc = await Promise.race([loadingTask.promise, timeoutPromise]);
    const numPages = doc.numPages;

    const metadata = await doc.getMetadata();
    const info = metadata?.info as Record<string, unknown> | undefined;
    const encrypted = info?.EncryptFilterName != null;

    const jsActions = await doc.getJSActions();
    const hasJsActions = jsActions !== null && (
      jsActions instanceof Map ? jsActions.size > 0 : Object.keys(jsActions).length > 0
    );

    const openAction = await doc.getOpenAction();
    const openActionKeys = openAction instanceof Map
      ? Array.from(openAction.keys())
      : openAction
        ? Object.keys(openAction)
        : [];
    let hasOpenAction = openActionKeys.some((k) => k !== 'dest');
    if (!hasOpenAction && jsActions) {
      if (jsActions instanceof Map) {
        hasOpenAction = jsActions.has('OpenAction');
      } else if (typeof jsActions === 'object' && 'OpenAction' in jsActions) {
        hasOpenAction = true;
      }
    }

    const catalogAttachments = await doc.getAttachments();
    let attachmentCount = catalogAttachments instanceof Map
      ? catalogAttachments.size
      : catalogAttachments
        ? Object.keys(catalogAttachments).length
        : 0;

    let pagesWithJs = 0;
    if (numPages <= 100) {
      for (let i = 1; i <= numPages; i++) {
        const page = await doc.getPage(i);
        try {
          let pageHasJs = false;
          const pageJs = await page.getJSActions();
          if (pageJs !== null) {
            if (pageJs instanceof Map ? pageJs.size > 0 : Object.keys(pageJs).length > 0) {
              pageHasJs = true;
            }
          }
          const annotations = await page.getAnnotations();
          for (const annot of annotations) {
            if (annot.annotationType === 17) {
              attachmentCount++;
            }
            const hasActions = Boolean(annot.actions);
            const hasUnsafeJs = typeof annot.unsafeUrl === 'string' &&
              annot.unsafeUrl.toLowerCase().startsWith('javascript:');
            if (hasActions || hasUnsafeJs) {
              pageHasJs = true;
            }
          }
          if (pageHasJs) {
            pagesWithJs++;
          }
        } finally {
          page.cleanup();
        }
      }
    }

    return {
      ok: true,
      numPages,
      encrypted,
      hasOpenAction,
      hasJsActions,
      attachmentCount,
      pagesWithJs,
    };
  } catch (err: unknown) {
    const errorName = (err as { name?: string })?.name;
    if (errorName === 'PasswordException') {
      return { ok: false, code: 'PDF_ENCRYPTED' };
    }
    return { ok: false, code: 'PDF_CORRUPT' };
  } finally {
    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
    }
    await loadingTask.destroy();
  }
}
