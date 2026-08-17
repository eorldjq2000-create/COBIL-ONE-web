"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbaStaffSelectFieldProps {
  allStaff: any[];
  employeeUid: string;
  employeeName: string;
  setEmployeeName: (val: string) => void;
  isDirectInput: boolean;
  handleStaffChange: (uid: string) => void;
}

export function AlbaStaffSelectField({
  allStaff,
  employeeUid,
  employeeName,
  setEmployeeName,
  isDirectInput,
  handleStaffChange,
}: AlbaStaffSelectFieldProps) {
  const { t } = useLanguage();

  return (
    <>
      <div>
        <label htmlFor="albastaffselectfield-select-1" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("지급 대상 임직원 *")}
        </label>
        <select id="albastaffselectfield-select-1"
          required
          value={employeeUid}
          onChange={(e) => handleStaffChange(e.target.value)}
          className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">{t("-- 지급 대상 선택 --")}</option>
          {allStaff.map((s) => (
            <option key={s.uid} value={s.uid}>
              {s.user_name} ({s.branch || "본사"} - {s.work_type || "근무자"})
            </option>
          ))}
          <option value="direct">
            {t("✍️ 외부 인원 직접 기입 (기타 프리랜서)")}
          </option>
        </select>
      </div>

      {isDirectInput && (
        <div>
          <label htmlFor="albastaffselectfield-input-2" className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("지급 대상자명 *")}
          </label>
          <input id="albastaffselectfield-input-2"
            required
            type="text"
            value={employeeName}
            onChange={(e) => setEmployeeName(e.target.value)}
            placeholder={t("대상자 이름 입력")}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
          />
        </div>
      )}
    </>
  );
}
