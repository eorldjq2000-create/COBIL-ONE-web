'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, KeyRound, ShieldAlert, Wrench } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import { signOut } from '@/lib/v2/auth';
import LicenseActivationModal from './LicenseActivationModal';

interface RawLicensePayload {
  enabled?: boolean;
  configured?: boolean;
  status?: string;
  plan?: string | null;
  remainingDays?: number;
  remaining_days?: number;
  expiresAt?: string | number | null;
  expires_at?: string | number | null;
  daysRemaining?: number; licenseExpiresAt?: string | null;
  salesChannel?: string | null;
  sales_channel?: string | null;
  readOnly?: boolean;
  read_only?: boolean;
}

interface NormalizedLicense {
  remainingDays: number;
  expiresDateLabel: string;
  salesChannel: string | null;
  readOnly: boolean;
  tier: 'expired' | '1d' | '7d' | '30d' | 'ok';
}

function normalizeLicense(raw: RawLicensePayload | null): NormalizedLicense | null {
  if (!raw || raw.enabled === false || raw.configured === false || raw.status === 'UNCONFIGURED') {
    return null;
  }
  const rawExp = raw.licenseExpiresAt ?? raw.expiresAt ?? raw.expires_at ?? null;
  const expMs = typeof rawExp === 'number' ? rawExp : rawExp ? Date.parse(String(rawExp)) : NaN;
  const expiresDateLabel = Number.isFinite(expMs) ? new Date(expMs).toISOString().slice(0, 10) : '-';

  const rawDays = typeof raw.daysRemaining === 'number' ? raw.daysRemaining : typeof raw.remainingDays === 'number'
    ? raw.remainingDays
    : typeof raw.remaining_days === 'number'
      ? raw.remaining_days
      : Number.isFinite(expMs)
        ? Math.ceil((expMs - Date.now()) / 86_400_000)
        : 0;
  const remainingDays = Math.max(0, Math.trunc(rawDays));
  const statusUpper = (raw.status || '').toUpperCase();
  const readOnly = Boolean(
    raw.readOnly ?? raw.read_only ?? (statusUpper === 'EXPIRED' || statusUpper === 'READ_ONLY' || statusUpper === 'SUSPENDED' || remainingDays <= 0)
  );
  const tier: NormalizedLicense['tier'] = readOnly
    ? 'expired'
    : remainingDays <= 1
      ? '1d'
      : remainingDays <= 7
        ? '7d'
        : remainingDays <= 30
          ? '30d'
          : 'ok';

  return {
    remainingDays,
    expiresDateLabel,
    salesChannel: raw.salesChannel ?? raw.sales_channel ?? null,
    readOnly,
    tier,
  };
}

const TIER_STYLES: Record<NormalizedLicense['tier'], string> = {
  expired: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100',
  '1d': 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100',
  '7d': 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100',
  '30d': 'border-yellow-300 bg-yellow-50 text-yellow-950 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100',
  ok: 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100',
};

export interface LicenseStatusBannerProps {
  onLicenseUpdated?: () => void;
}

export default function LicenseStatusBanner({ onLicenseUpdated }: LicenseStatusBannerProps) {
  const { me, loading: authLoading } = useAuth();
  const companyId = me?.currentCompanyId ?? null;
  const { t, routeLang } = useLanguage();
  const [license, setLicense] = useState<NormalizedLicense | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const loadLicense = useCallback(async () => {
    if (authLoading || !companyId) {
      setLicense(null);
      return;
    }
    try {
      const res = await apiFetch('/api/v2/me/license', { headers: { 'x-company-id': companyId } });
      if (res.status === 409) {
        setLicense(null); await signOut().catch(() => undefined); window.location.assign(`/${routeLang}/login`); return;
      }
      if (!res.ok) {
        setLicense(null);
        return;
      }
      const data = (await res.json()) as RawLicensePayload;
      setLicense(normalizeLicense(data));
    } catch {
      setLicense(null);
    }
  }, [authLoading, companyId, routeLang]);

  useEffect(() => {
    void loadLicense();
  }, [loadLicense]);

  if (!license) return null;

  const warningText =
    license.tier === 'expired'
      ? t('local.license.expiredReadOnlyNotice')
      : license.tier === '1d'
        ? t('local.license.warn1d')
        : license.tier === '7d'
          ? t('local.license.warn7d')
          : license.tier === '30d'
            ? t('local.license.warn30d')
            : null;

  return (
    <>
      <div
        data-testid="license-status-banner"
        data-alert-tier={license.tier}
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${TIER_STYLES[license.tier]}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {license.readOnly ? (
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          ) : license.tier !== 'ok' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <KeyRound className="h-4 w-4 shrink-0 opacity-75" />
          )}
          <span className="font-semibold">{t('local.license.title')}</span>
          <span className="rounded bg-black/10 px-1.5 py-0.5 font-mono font-bold dark:bg-white/15">
            {`D-${license.remainingDays}`}
          </span>
          <span>{`${t('local.license.expiresAtLabel')}: ${license.expiresDateLabel}`}</span>
          {license.salesChannel && (
            <span className="rounded border border-current/25 px-1.5 py-0.5 text-[11px] font-medium">
              {`${t('local.license.channelLabel')}: ${license.salesChannel}`}
            </span>
          )}
          {license.readOnly && (
            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
              {t('local.license.readOnlyBadge')}
            </span>
          )}
          {warningText && <span className="font-medium">{warningText}</span>}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={`/${routeLang}/local-tools`}
            className="inline-flex items-center gap-1 rounded-md border border-current/25 px-2.5 py-1 font-medium hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-white/10"
          >
            <Wrench className="h-3.5 w-3.5" />
            {t('local.license.localToolsLink')}
          </Link>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-md bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {t('local.license.activateOrExtendBtn')}
          </button>
        </div>
      </div>

      <LicenseActivationModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={async () => {
          await loadLicense();
          onLicenseUpdated?.();
        }}
      />
    </>
  );
}
