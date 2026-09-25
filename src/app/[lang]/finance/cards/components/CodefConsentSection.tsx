'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export interface CodefConsentValues {
  collection: boolean;
  third_party: boolean;
}

export interface CodefConsentSectionProps {
  value: CodefConsentValues;
  onChange: (val: CodefConsentValues) => void;
  disabled?: boolean;
}

export function CodefConsentSection({ value, onChange, disabled }: CodefConsentSectionProps) {
  const { t } = useLanguage();
  const [openCollection, setOpenCollection] = useState(false);
  const [openThirdParty, setOpenThirdParty] = useState(false);

  const allChecked = value.collection && value.third_party;

  const handleToggleAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    onChange({ collection: checked, third_party: checked });
  };

  const handleToggleSingle = (key: keyof CodefConsentValues, checked: boolean) => {
    onChange({ ...value, [key]: checked });
  };

  return (
    <div className="space-y-2 border border-neutral-200 dark:border-neutral-700 rounded-xl p-3 bg-neutral-50/60 dark:bg-neutral-800/40 text-xs">
      <div className="pb-2 border-b border-neutral-200 dark:border-neutral-700">
        <label className="flex items-center gap-2 cursor-pointer font-semibold text-neutral-800 dark:text-neutral-200">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={handleToggleAll}
            disabled={disabled}
            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
          />
          <span>{t('카드사 연결 필수 동의 전체 확인')}</span>
        </label>
      </div>

      <div className="space-y-2 pt-1">
        <div className="rounded-lg bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 p-2.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={value.collection}
                onChange={(e) => handleToggleSingle('collection', e.target.checked)}
                disabled={disabled}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
              />
              <span>{t('(필수) 법인카드 승인내역 자동 수집 및 이용 동의')}</span>
            </label>
            <button
              type="button"
              onClick={() => setOpenCollection(!openCollection)}
              className="text-[11px] text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 flex items-center gap-0.5 ml-2"
            >
              {openCollection ? t('접기') : t('자세히')}
              {openCollection ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
          {openCollection && (
            <div className="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 overflow-x-auto">
              <table className="w-full text-[10px] text-neutral-600 dark:text-neutral-400">
                <tbody>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('수집·이용 목적')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('법인카드 승인내역 자동 수집·경비 처리')}</td>
                  </tr>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('수집 항목')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('카드사 로그인 아이디, 카드 승인내역(승인일시·가맹점·금액·카드번호 일부)')}</td>
                  </tr>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('보유 및 이용 기간')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('연결 키는 연결 해제 시 즉시 파기, 수집한 승인내역은 회계 증빙으로 5년(국세기본법)')}</td>
                  </tr>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('비밀번호 처리')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('비밀번호는 저장하지 않음(암호화 전송 후 즉시 폐기)')}</td>
                  </tr>
                  <tr>
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('동의 거부 권리 및 불이익')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('동의를 거부할 수 있으며, 거부하면 자동 수집만 사용할 수 없고 카드 내역 엑셀 업로드·직접 입력은 그대로 쓸 수 있음')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-lg bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 p-2.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={value.third_party}
                onChange={(e) => handleToggleSingle('third_party', e.target.checked)}
                disabled={disabled}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
              />
              <span>{t('(필수) 헥토데이터(CODEF) 개인정보 제3자 제공 동의')}</span>
            </label>
            <button
              type="button"
              onClick={() => setOpenThirdParty(!openThirdParty)}
              className="text-[11px] text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 flex items-center gap-0.5 ml-2"
            >
              {openThirdParty ? t('접기') : t('자세히')}
              {openThirdParty ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
          {openThirdParty && (
            <div className="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 overflow-x-auto">
              <table className="w-full text-[10px] text-neutral-600 dark:text-neutral-400">
                <tbody>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('제공받는 자')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('헥토데이터 주식회사(CODEF 서비스)')}</td>
                  </tr>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('제공 목적')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('카드사 연결·승인내역 조회 대행')}</td>
                  </tr>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('제공 항목')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('카드사 로그인 아이디·암호화된 비밀번호, 카드사 코드')}</td>
                  </tr>
                  <tr className="border-b border-neutral-50 dark:border-neutral-800/50">
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('보유 및 이용 기간')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('조회 처리 후 즉시 파기(연결 키는 연결 해제 시 즉시 파기)')}</td>
                  </tr>
                  <tr>
                    <td className="py-1 pr-2 font-medium text-neutral-500 shrink-0 whitespace-nowrap align-top">{t('동의 거부 권리 및 불이익')}</td>
                    <td className="py-1 text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('동의를 거부할 수 있으며, 거부하면 자동 수집만 사용할 수 없고 카드 내역 엑셀 업로드·직접 입력은 그대로 쓸 수 있음')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="pt-1 text-[10px] text-neutral-500 dark:text-neutral-400 leading-relaxed bg-neutral-100/50 dark:bg-neutral-800/60 p-2 rounded-lg">
        <p>ⓘ {t('동의를 거부할 수 있으며, 거부하면 자동 수집만 사용할 수 없고 카드 내역 엑셀 업로드·직접 입력은 그대로 쓸 수 있음')}</p>
      </div>
    </div>
  );
}
