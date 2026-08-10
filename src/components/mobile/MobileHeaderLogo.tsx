"use client";

import React from "react";
import { useAuth } from "@/contexts/AuthContext";

export default function MobileHeaderLogo() {
  const { appUser } = useAuth();

  return (
    <div className="flex items-center gap-2">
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
