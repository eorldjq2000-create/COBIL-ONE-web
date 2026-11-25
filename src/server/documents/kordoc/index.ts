import {
  parse,
  markdownToHwpx,
  type DocumentMetadata,
  type FileType,
  type IRBlock,
  type ParseWarning,
} from 'kordoc';

export const MAX_KORDOC_BYTES = 20 * 1024 * 1024;
export const ALLOWED_HWP_EXTENSIONS = ['.hwp', '.hwpx'] as const;

export type KoreanDocPreset = 'official' | 'report';

export type KoreanDocErrorCode =
  | 'EMPTY_INPUT'
  | 'FILE_TOO_LARGE'
  | 'INVALID_EXTENSION'
  | 'INVALID_MAGIC_BYTES'
  | 'PARSE_FAILED'
  | 'EXPORT_FAILED';

export type KoreanDocParseResult =
  | {
      success: true;
      fileType: FileType;
      markdown: string;
      blocks: IRBlock[];
      metadata?: DocumentMetadata;
      warnings?: ParseWarning[];
    }
  | {
      success: false;
      code: KoreanDocErrorCode;
      message: string;
    };

export type TemplateVariables = Record<string, string | number | boolean>;

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0] as const;
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;

function hasMagic(buf: Uint8Array, magic: readonly number[]): boolean {
  if (buf.length < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (buf[i] !== magic[i]) return false;
  }
  return true;
}

function getExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return filename.slice(dotIdx).toLowerCase();
}

export function renderMarkdownTemplate(template: string, variables: TemplateVariables): string {
  if (!template.includes('{{')) return template;
  let result = '';
  let cursor = 0;

  while (cursor < template.length) {
    const openIdx = template.indexOf('{{', cursor);
    if (openIdx === -1) {
      result += template.slice(cursor);
      break;
    }
    const closeIdx = template.indexOf('}}', openIdx + 2);
    if (closeIdx === -1) {
      result += template.slice(cursor);
      break;
    }
    result += template.slice(cursor, openIdx);
    const key = template.slice(openIdx + 2, closeIdx).trim();
    if (key.length > 0 && Object.prototype.hasOwnProperty.call(variables, key)) {
      result += String(variables[key]);
    } else {
      result += template.slice(openIdx, closeIdx + 2);
    }
    cursor = closeIdx + 2;
  }
  return result;
}

export async function parseKoreanDocument(
  input: Buffer | Uint8Array,
  options?: { filename?: string }
): Promise<KoreanDocParseResult> {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.byteLength === 0) {
    return { success: false, code: 'EMPTY_INPUT', message: '빈 파일은 처리할 수 없습니다.' };
  }
  if (buf.byteLength > MAX_KORDOC_BYTES) {
    return {
      success: false,
      code: 'FILE_TOO_LARGE',
      message: '파일 크기는 20MB를 초과할 수 없습니다.',
    };
  }

  if (options?.filename) {
    const ext = getExtension(options.filename);
    if (ext !== '.hwp' && ext !== '.hwpx') {
      return {
        success: false,
        code: 'INVALID_EXTENSION',
        message: '지원하지 않는 파일 확장자입니다. (.hwp, .hwpx만 허용)',
      };
    }
    const validMagic =
      ext === '.hwp' ? hasMagic(buf, OLE2_MAGIC) : hasMagic(buf, ZIP_MAGIC);
    if (!validMagic) {
      return {
        success: false,
        code: 'INVALID_MAGIC_BYTES',
        message: '파일 시그니처가 확장자와 일치하지 않습니다.',
      };
    }
  } else if (!hasMagic(buf, OLE2_MAGIC) && !hasMagic(buf, ZIP_MAGIC)) {
    return {
      success: false,
      code: 'INVALID_MAGIC_BYTES',
      message: '유효한 HWP/HWPX 바이너리 시그니처가 아닙니다.',
    };
  }

  try {
    const parsed = await parse(buf);
    if (!parsed.success) {
      return {
        success: false,
        code: 'PARSE_FAILED',
        message: '문서 내용을 파싱할 수 없습니다.',
      };
    }
    return {
      success: true,
      fileType: parsed.fileType,
      markdown: parsed.markdown,
      blocks: parsed.blocks,
      metadata: parsed.metadata,
      warnings: parsed.warnings,
    };
  } catch {
    return {
      success: false,
      code: 'PARSE_FAILED',
      message: '문서 파싱 중 오류가 발생했습니다.',
    };
  }
}

export async function exportMarkdownToHwpx(
  markdown: string,
  options?: { preset?: KoreanDocPreset; template?: string; variables?: TemplateVariables }
): Promise<Buffer> {
  const source = options?.template ?? markdown;
  const rendered = options?.variables ? renderMarkdownTemplate(source, options.variables) : source;
  if (!rendered.trim()) throw new Error('EMPTY_EXPORT_CONTENT');
  const gongmun = options?.preset ? { preset: options.preset } : undefined;
  const arrayBuffer = await markdownToHwpx(rendered, gongmun ? { gongmun } : undefined);
  return Buffer.from(arrayBuffer);
}

export function sanitizeExportFilename(filename?: string): string {
  const raw = (filename ?? '').trim();
  const base = raw.split('/').pop()?.split('\\').pop() ?? '';
  let cleaned = '';
  for (let i = 0; i < base.length; i += 1) {
    const ch = base[i];
    const code = base.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) continue;
    if ('"\';<>:*?|'.includes(ch)) continue;
    cleaned += ch;
  }
  cleaned = cleaned.replace(/^\.+/, '').trim();
  if (!cleaned) cleaned = 'document';
  if (!cleaned.toLowerCase().endsWith('.hwpx')) {
    cleaned = `${cleaned}.hwpx`;
  }
  return cleaned;
}

export function buildHwpxContentDisposition(filename?: string): string {
  const safe = sanitizeExportFilename(filename);
  const asciiFallback = safe.replace(/[^\x20-\x7e]/g, '_') || 'document.hwpx';
  const encoded = encodeURIComponent(safe);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
