export function splitPages(
  canvasHeightPx: number,
  pageHeightPx: number
): number[] {
  if (canvasHeightPx <= 0 || pageHeightPx <= 0) {
    return [0];
  }
  const pages: number[] = [];
  let y = 0;
  while (y < canvasHeightPx) {
    pages.push(y);
    y += pageHeightPx;
  }
  return pages.length > 0 ? pages : [0];
}

export function sanitizePdfFileName(fileName: string): string {
  const sanitized = fileName.replace(/[\\/:*?"<>|]/g, "_").trim();
  return sanitized.length > 0 ? sanitized : "document";
}

export async function exportElementToPdf(
  el: HTMLElement,
  fileName: string
): Promise<void> {
  type StyleBackup = {
    element: HTMLElement;
    overflow: string;
    maxHeight: string;
  };
  const backups: StyleBackup[] = [];

  if (el.dataset?.pdfExpand === 'true') {
    let curr: HTMLElement | null = el;
    while (curr) {
      backups.push({
        element: curr,
        overflow: curr.style.overflow,
        maxHeight: curr.style.maxHeight,
      });
      curr.style.overflow = 'visible';
      curr.style.maxHeight = 'none';
      curr = curr.parentElement;
    }
  }

  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }

    const canvas = await html2canvas(el, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });

    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = 210;
    const pdfHeight = 297;

    // Calculate page height in canvas pixel scale
    const pageHeightPx = (canvas.width * pdfHeight) / pdfWidth;
    const pageStarts = splitPages(canvas.height, pageHeightPx);

    for (let i = 0; i < pageStarts.length; i++) {
      if (i > 0) {
        pdf.addPage();
      }
      const startY = pageStarts[i];
      const sliceHeight = Math.min(pageHeightPx, canvas.height - startY);

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;

      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          startY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
        const pageImgData = pageCanvas.toDataURL('image/png');
        const slicePdfHeight = (sliceHeight * pdfWidth) / canvas.width;
        pdf.addImage(pageImgData, 'PNG', 0, 0, pdfWidth, slicePdfHeight);
      }
    }

    const cleanName = sanitizePdfFileName(fileName);
    pdf.save(`${cleanName}.pdf`);
  } finally {
    for (const b of backups) {
      b.element.style.overflow = b.overflow;
      b.element.style.maxHeight = b.maxHeight;
    }
  }
}
