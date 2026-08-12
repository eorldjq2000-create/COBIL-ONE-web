export const getDictionary = async (locale: string) => {
  const fileMap: Record<string, string> = { ko: 'ko', en: 'en', ja: 'ja', jp: 'ja', zh: 'zh' };
  const file = fileMap[locale?.toLowerCase()] || 'ko';
  const dict = (await import(`../../locales/${file}.json`)).default;
  return (key: string) => dict[key] || key;
};

