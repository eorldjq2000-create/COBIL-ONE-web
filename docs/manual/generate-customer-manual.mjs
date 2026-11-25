import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MD_PATH = path.join(__dirname, 'COBIL-ONE_고객안내매뉴얼_v1.0.md');
const PDF_PATH = path.join(__dirname, 'COBIL-ONE_고객안내매뉴얼_v1.0.pdf');

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInline(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

function markdownToHtml(md) {
  const lines = md.split(/\r?\n/);
  const parts = [];
  let listType = null;
  let quoteLines = [];

  const flushList = () => {
    if (listType) {
      parts.push(`</${listType}>`);
      listType = null;
    }
  };

  const flushQuote = () => {
    if (quoteLines.length > 0) {
      parts.push(`<blockquote>${quoteLines.map((l) => renderInline(l)).join('<br />')}</blockquote>`);
      quoteLines = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      flushQuote();
      continue;
    }

    if (trimmed === '---') {
      flushList();
      flushQuote();
      parts.push('<hr />');
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushList();
      quoteLines.push(trimmed.slice(2));
      continue;
    }
    flushQuote();

    if (trimmed.startsWith('# ')) {
      flushList();
      parts.push(`<div class="doc-hero"><h1>${renderInline(trimmed.slice(2))}</h1><p class="subtitle">사내 구축형 ERP · 그룹웨어 · 문서자동화 통합 업무 플랫폼</p></div>`);
      continue;
    }
    if (trimmed.startsWith('## ')) {
      flushList();
      parts.push(`<h2>${renderInline(trimmed.slice(3))}</h2>`);
      continue;
    }
    if (trimmed.startsWith('### ')) {
      flushList();
      parts.push(`<h3>${renderInline(trimmed.slice(4))}</h3>`);
      continue;
    }

    const olMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
        parts.push('<ol>');
      }
      parts.push(`<li>${renderInline(olMatch[2])}</li>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
        parts.push('<ul>');
      }
      parts.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    flushList();
    parts.push(`<p>${renderInline(trimmed)}</p>`);
  }

  flushList();
  flushQuote();
  return parts.join('\n');
}

function buildHtmlDocument(bodyHtml) {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>COBIL-ONE 고객 안내 매뉴얼 v1.0</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 16mm 20mm 16mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
      color: #1e293b;
      font-size: 10.5pt;
      line-height: 1.65;
      margin: 0;
      padding: 0;
    }
    .doc-hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
      color: #ffffff;
      padding: 22px 24px;
      border-radius: 10px;
      margin-bottom: 18px;
    }
    .doc-hero h1 {
      margin: 0 0 6px 0;
      font-size: 19pt;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .doc-hero .subtitle {
      margin: 0;
      font-size: 10pt;
      color: #cbd5e1;
    }
    h2 {
      margin-top: 22px;
      margin-bottom: 10px;
      padding: 7px 12px;
      background: #f1f5f9;
      border-left: 4px solid #1d4ed8;
      border-radius: 4px;
      font-size: 13pt;
      color: #0f172a;
      page-break-after: avoid;
    }
    h3 {
      margin-top: 14px;
      margin-bottom: 6px;
      font-size: 11pt;
      color: #1e3a8a;
      page-break-after: avoid;
    }
    p {
      margin: 6px 0 10px 0;
    }
    ul, ol {
      margin: 6px 0 12px 0;
      padding-left: 20px;
    }
    li {
      margin-bottom: 5px;
    }
    blockquote {
      margin: 10px 0 14px 0;
      padding: 10px 14px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-left: 4px solid #2563eb;
      border-radius: 6px;
      color: #1e3a8a;
      font-size: 9.8pt;
      page-break-inside: avoid;
    }
    code {
      font-family: Consolas, "Courier New", monospace;
      background: #f1f5f9;
      color: #0f172a;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 9.2pt;
      border: 1px solid #e2e8f0;
    }
    hr {
      border: none;
      border-top: 1px solid #e2e8f0;
      margin: 16px 0;
    }
    strong {
      color: #0f172a;
      font-weight: 700;
    }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

function findFallbackExecutable() {
  const candidates = [];
  const localMsPlaywright = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (fs.existsSync(localMsPlaywright)) {
    const dirs = fs.readdirSync(localMsPlaywright).sort().reverse();
    for (const d of dirs) {
      if (d.startsWith('chromium-')) {
        candidates.push(path.join(localMsPlaywright, d, 'chrome-win64', 'chrome.exe'));
        candidates.push(path.join(localMsPlaywright, d, 'chrome-win', 'chrome.exe'));
      } else if (d.startsWith('chromium_headless_shell-')) {
        candidates.push(
          path.join(localMsPlaywright, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
        );
      }
    }
  }
  candidates.push(
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  );
  return candidates.find((p) => p && fs.existsSync(p));
}

async function launchBrowser() {
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    const executablePath = findFallbackExecutable();
    if (!executablePath) throw err;
    console.log(`[Manual PDF] Using browser executable: ${executablePath}`);
    return await chromium.launch({ headless: true, executablePath });
  }
}

async function generatePdf() {
  if (!fs.existsSync(MD_PATH)) {
    throw new Error(`Markdown manual not found: ${MD_PATH}`);
  }
  const md = fs.readFileSync(MD_PATH, 'utf8');
  const html = buildHtmlDocument(markdownToHtml(md));

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.pdf({
      path: PDF_PATH,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;text-align:center;font-size:8pt;color:#64748b;font-family:Malgun Gothic,sans-serif;">COBIL-ONE 고객 안내 매뉴얼 v1.0 &nbsp;|&nbsp; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: {
        top: '18mm',
        bottom: '20mm',
        left: '16mm',
        right: '16mm',
      },
    });
  } finally {
    await browser.close();
  }

  const bytes = fs.readFileSync(PDF_PATH);
  const header = bytes.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new Error(`Generated file does not have valid %PDF- header (got ${header})`);
  }
  console.log(`[Manual PDF] Generated: ${PDF_PATH} (${bytes.length} bytes, header=${header})`);
}

generatePdf().catch((err) => {
  console.error('[Manual PDF] Failed:', err.message);
  process.exit(1);
});
