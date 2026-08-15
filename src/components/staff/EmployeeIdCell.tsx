"use client";

import React, { useState } from "react";
import { StaffUser } from "@/hooks/useStaffManagement";
import { useLanguage } from "@/contexts/LanguageContext";

interface EmployeeIdCellProps {
  user: StaffUser;
  canEdit: boolean;
  onEmployeeIdChange?: (user: StaffUser, employee_id: string) => void;
}

export function EmployeeIdCell({
  user,
  canEdit,
  onEmployeeIdChange,
}: EmployeeIdCellProps) {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [empIdInput, setEmpIdInput] = useState<string>("");

  const commitEmpId = () => {
    if (empIdInput !== (user.employee_id || "")) {
      onEmployeeIdChange?.(user, empIdInput);
    }
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <input
        type="text"
        value={empIdInput}
        onChange={(e) => setEmpIdInput(e.target.value)}
        onBlur={commitEmpId}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitEmpId();
          else if (e.key === "Escape") setIsEditing(false);
        }}
        autoFocus
        placeholder={t("사번 입력")}
        className="w-24 bg-white dark:bg-neutral-800 border border-indigo-500 rounded px-2 py-0.5 text-xs font-mono outline-none"
      />
    );
  }

  if (canEdit) {
    return (
      <button
        onClick={() => {
          setEmpIdInput(user.employee_id || "");
          setIsEditing(true);
        }}
        className="text-xs font-mono px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300 border border-transparent hover:border-gray-200 dark:hover:border-neutral-700"
        title={t("클릭하여 사번 수정")}
      >
        {user.employee_id || (
          <span className="text-gray-400 font-sans italic">{t("사번 미지정")}</span>
        )}
      </button>
    );
  }

  return (
    <span className="text-xs font-mono text-gray-600 dark:text-gray-400">
      {user.employee_id || "-"}
    </span>
  );
}
