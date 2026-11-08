const dictionaries = {
  ko: () => import('../../locales/ko.json'),
  en: () => import('../../locales/en.json'),
  ja: () => import('../../locales/ja.json'),
  zh: () => import('../../locales/zh.json'),
} as const;

export const getDictionary = async (locale: string) => {
  const norm = locale?.toLowerCase();
  const file = norm === 'jp' ? 'ja' : norm;
  const loader = (file && file in dictionaries)
    ? dictionaries[file as keyof typeof dictionaries]
    : dictionaries.ko;
  const dict = (await loader()).default;
  return (key: string) => (dict as any)?.[key] || key;
};


