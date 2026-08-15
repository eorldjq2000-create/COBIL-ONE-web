export function printPayStubContent(
  month: string,
  contentHtml: string
) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;

  const [y, m] = month.split("-");
  printWindow.document.write(`
    <html>
      <head>
        <title>${y}년 ${m}월분 급여명세서 인쇄</title>
        <style>
          body { font-family: 'Malgun Gothic', sans-serif; padding: 20px; color: black; background: white; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; text-align: center; }
          th, td { border: 1px solid black; padding: 8px; }
          th { background-color: #f3f4f6; }
          .title { text-align: center; font-size: 24px; font-weight: bold; margin-bottom: 3px; }
          .month-sub { text-align: center; font-size: 18px; font-weight: bold; margin-bottom: 5px; color: #374151; }
          .subtitle { text-align: center; font-size: 13px; margin-bottom: 20px; color: #555; }
          .info-text { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
          .text-right { text-align: right; }
          .font-bold { font-weight: bold; }
        </style>
      </head>
      <body>
        ${contentHtml}
        <script>
          window.onload = () => { window.print(); window.close(); }
        </script>
      </body>
    </html>
  `);
  printWindow.document.close();
}
