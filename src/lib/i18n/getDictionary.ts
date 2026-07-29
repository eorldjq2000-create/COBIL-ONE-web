import { translations, Language } from '@/contexts/LanguageContext';

export const getDictionary = (locale: string) => {
  const langKey = locale.toUpperCase() as Language;
  const dict = translations[langKey] || translations['KO'];
  return (key: string) => dict[key] || key;
};
