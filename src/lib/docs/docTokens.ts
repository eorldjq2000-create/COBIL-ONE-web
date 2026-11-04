export function generateDocSearchTokens(
  title: string,
  tags: string[] = []
): string[] {
  const tokenSet = new Set<string>();

  const addPrefixes = (raw: string) => {
    if (!raw) return;
    const clean = raw.toLowerCase().trim();
    if (clean.length < 2) return;

    // 전체 토큰 자체 (최대 30자)
    tokenSet.add(clean.slice(0, 30));

    // 2자 ~ 10자 접두사 생성
    const maxLen = Math.min(10, clean.length);
    for (let len = 2; len <= maxLen; len++) {
      tokenSet.add(clean.slice(0, len));
    }
  };

  // 1. 제목 단어별 분리 및 접두사
  if (typeof title === 'string') {
    const words = title
      .split(/[\s,._\-[\]()]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    for (const w of words) {
      addPrefixes(w);
    }
    // 제목 공백 제거 전체에 대해서도 접두사
    const nospace = title.replace(/\s+/g, '');
    if (nospace !== title) {
      addPrefixes(nospace);
    }
  }

  // 2. 태그 접두사
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if (typeof tag === 'string') {
        addPrefixes(tag);
      }
    }
  }

  return Array.from(tokenSet);
}
