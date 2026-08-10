"use client";

import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import GeneralLedgerFrame from "@/components/finance/GeneralLedgerFrame";

export default function GeneralLedgerPage() {
  const { t } = useLanguage();

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8 max-w-7xl mx-auto space-y-6">
        <div className="flex items-center gap-4 mb-2">
          <Link href="/finance" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-gray-500" />
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('총계정원장 (General Ledger)')}</h1>
        </div>

        <GeneralLedgerFrame />
      </div>
    </SubscriptionGuard>
  );
}

