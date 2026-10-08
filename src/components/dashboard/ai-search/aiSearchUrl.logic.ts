/**
 * aiSearchUrl.logic.ts
 * 순수 함수: AI 검색 질문 속 웹 URL 추출 및 웹 컨텍스트 마크다운 빌드
 */

export function extractFirstUrl(text: string): string | null {
  if (!text || typeof text !== 'string') return null;
  const match = text.match(/https?:\/\/[^\s가-힣ㄱ-ㅎㅏ-ㅣ\)\]"']+/);
  if (!match) return null;

  const cleaned = match[0].replace(/[.,]+$/, '');
  if (cleaned === 'http://' || cleaned === 'https://') return null;
  return cleaned;
}

export function buildWebContext(url: string, markdown: string): string {
  const header = `\n\n--- [참고 웹페이지] ---\n주소: ${url}\n`;
  const safeMarkdown = typeof markdown === 'string' ? markdown : '';
  if (safeMarkdown.length > 8000) {
    return `${header}${safeMarkdown.slice(0, 8000)}\n(이하 생략)`;
  }
  return `${header}${safeMarkdown}`;
}
