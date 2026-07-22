"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'KO' | 'EN' | 'JP' | 'ZH';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
}

const translations: Record<Language, Record<string, string>> = {
  KO: {
    'nav.dashboard': '재고 대시보드',
    'nav.transactions': '입출고 내역',
    'nav.transfer': '지점 간 재고이동',
    'nav.clients': '거래처 관리',
    'nav.meetings': '온라인 회의 (AI)',
    'nav.notice': '공지사항게시판',
    'nav.settings': '시스템설정',
    'nav.billing': '구독 및 결제 관리',
    'nav.logout': '안전하게 로그아웃',
    'nav.guest': '게스트님',
    'nav.admin': '관리자',
    'billing.staffLimit': '이용 가능 직원 수',
    'billing.baseStaff': '기본 5명 제공',
    'billing.extraStaff': '선택 모듈당 5명 추가',
  },
  EN: {
    'nav.dashboard': 'Inventory Dashboard',
    'nav.transactions': 'In/Out History',
    'nav.transfer': 'Branch Transfer',
    'nav.clients': 'Client Management',
    'nav.meetings': 'Online Meetings (AI)',
    'nav.notice': 'Notice Board',
    'nav.settings': 'System Settings',
    'nav.billing': 'Subscription & Billing',
    'nav.logout': 'Sign Out Safely',
    'nav.guest': 'Guest',
    'nav.admin': 'Administrator',
    'billing.staffLimit': 'Available Staff Slots',
    'billing.baseStaff': '5 Base Slots',
    'billing.extraStaff': '+5 Slots per Module',
  },
  JP: {
    'nav.dashboard': '在庫ダッシュボード',
    'nav.transactions': '入 de 出庫履歴',
    'nav.transfer': '拠点間移動',
    'nav.clients': '取引先管理',
    'nav.meetings': 'オンライン会議 (AI)',
    'nav.notice': 'お知らせ掲示板',
    'nav.settings': ' 시스템設定',
    'nav.billing': 'サブスク・決済管理',
    'nav.logout': 'ログアウト',
    'nav.guest': 'ゲスト様',
    'nav.admin': '管理者',
    'billing.staffLimit': '利用可能スタッフ数',
    'billing.baseStaff': '基本5名提供',
    'billing.extraStaff': 'モジュール毎に5名追加',
  },
  ZH: {
    'nav.dashboard': '库存仪表板',
    'nav.transactions': '出入库明细',
    'nav.transfer': '调拨管理',
    'nav.clients': '往来单位管理',
    'nav.meetings': '在线会议 (AI)',
    'nav.notice': '公告栏',
    'nav.settings': '系统设置',
    'nav.billing': '订阅与账单管理',
    'nav.logout': '安全退出',
    'nav.guest': '访客',
    'nav.admin': '管理员',
    'billing.staffLimit': '可接入员工数',
    'billing.baseStaff': '基础包含 5 人',
    'billing.extraStaff': '每个模块额外增加 5 人',
  }
};

const LanguageContext = createContext<LanguageContextType>({
  lang: 'KO',
  setLang: () => {},
  t: (key: string) => key,
});

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [lang, setLangState] = useState<Language>('KO');

  useEffect(() => {
    const saved = localStorage.getItem('app_lang') as Language;
    if (saved && ['KO', 'EN', 'JP', 'ZH'].includes(saved)) {
      setLangState(saved);
    }
  }, []);

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    localStorage.setItem('app_lang', newLang);
  };

  const t = (key: string): string => {
    return translations[lang]?.[key] || translations['KO']?.[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
