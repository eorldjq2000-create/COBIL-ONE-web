"use client";

import React from "react";
import Image from "next/image";
import { useAuth } from "@/contexts/AuthContext";

export default function MobileHeaderLogo() {
  const { appUser } = useAuth();

  return (
    <div className="flex items-center gap-2">
      {appUser?.company_logo ? (
        <div className="relative w-7 h-7 overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shrink-0">
          <Image src={appUser.company_logo} alt="Company Logo" fill className="object-contain p-0.5" />
        </div>
      ) : (
        <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-blue-500 flex items-center justify-center text-white font-extrabold text-xs shadow-xs shrink-0">
          {appUser?.company_name?.[0] || "CO"}
        </div>
      )}
      <div className="flex flex-col">
        <span className="text-sm font-black tracking-tight text-neutral-900 dark:text-white leading-none">
          COBIL<span className="text-indigo-600 dark:text-indigo-400">-ONE</span>
        </span>
        <span className="text-[9px] font-semibold text-neutral-400 dark:text-neutral-500 leading-none mt-0.5">
          {appUser?.company_name || "Enterprise ERP"}
        </span>
      </div>
    </div>
  );
}
