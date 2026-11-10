import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { useAlarmSettings } from '@/hooks/settings/useAlarmSettings';
import AlarmCenterSection from '@/components/settings/AlarmCenterSection';
import DataExportCard from '@/components/settings/tabs/DataExportCard';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'user-1',
      role: 'master',
      company_code: 'COMP_01',
    },
  }),
}));

vi.mock('@/hooks/useFcmToken', () => ({
  useFcmToken: () => ({
    token: null,
    notificationPermissionStatus: 'default',
    requestPermission: vi.fn(),
  }),
}));

function SettingsTestHarness() {
  const alarm = useAlarmSettings();
  return (
    <div>
      <AlarmCenterSection
        appUser={{ role: 'master', company_code: 'COMP_01' }}
        enableAbnormalQty={alarm.enableAbnormalQty}
        setEnableAbnormalQty={alarm.setEnableAbnormalQty}
        abnormalQtyThreshold={alarm.abnormalQtyThreshold}
        setAbnormalQtyThreshold={alarm.setAbnormalQtyThreshold}
        isSavingAlarms={alarm.isSavingAlarms}
        handleSaveAlarmSettings={alarm.handleSaveAlarmSettings}
      />
      <DataExportCard />
    </div>
  );
}

describe('Workspace & Settings v2 compliance tests', () => {
  let restoreAuth: (() => void) | null = null;
  let postSettingRes: { status: number } | null = null;
  let settingHeaders: Record<string, string> = {};
  let exportRes: { status: number } | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    postSettingRes = null;
    settingHeaders = {};
    exportRes = null;

    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    globalThis.fetch = vi.fn().mockImplementation(async (url: string | URL, init?: RequestInit) => {
      const urlStr = typeof url === 'string' ? url : url.toString();
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      // Reject requests without valid company scope
      if (companyId !== 'COMP_01') {
        return {
          status: 400,
          ok: false,
          json: async () => ({ error: 'Missing or invalid x-company-id header' }),
        } as any;
      }

      // Settings write: POST /api/v2/operations/settings
      if (urlStr.includes('/api/v2/operations/settings') && method === 'POST') {
        const idempKey = headers.get('Idempotency-Key');
        if (!idempKey) {
          return {
            status: 400,
            ok: false,
            json: async () => ({ error: 'Missing Idempotency-Key' }),
          } as any;
        }
        headers.forEach((v, k) => {
          settingHeaders[k] = v;
        });
        postSettingRes = { status: 200 };
        return {
          status: 200,
          ok: true,
          json: async () => ({
            setting: { id: 's-1', setting_key: 'alarm_settings', value: {} },
          }),
        } as any;
      }

      // Settings list GET: /api/v2/operations/settings
      if (urlStr.includes('/api/v2/operations/settings') && method === 'GET') {
        return {
          status: 200,
          ok: true,
          json: async () => ({
            settings: [
              {
                setting_key: 'alarm_settings',
                value: { enableAbnormalQty: true, abnormalQtyThreshold: 100 },
              },
            ],
          }),
        } as any;
      }

      // Export endpoint: /api/v2/exports
      if (urlStr.includes('/api/v2/exports')) {
        exportRes = { status: 200 };
        return {
          status: 200,
          ok: true,
          blob: async () => new Blob(['item,qty\nA,10\n'], { type: 'text/csv' }),
          headers: new Headers({
            'Content-Disposition': 'attachment; filename="items.csv"',
          }),
          json: async () => ({ ok: true, export_id: 'exp-1' }),
        } as any;
      }

      return {
        status: 404,
        ok: false,
        json: async () => ({ error: `Route not found: ${method} ${urlStr}` }),
      } as any;
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
  });

  it('should save company setting via /api/v2/operations/settings with idempotency key and trigger export via /api/v2/exports', async () => {
    render(<SettingsTestHarness />);

    // Trigger save settings
    const saveBtn = screen.getByRole('button', { name: /설정 저장/i });
    fireEvent.click(saveBtn);

    // Trigger export
    const exportBtn = screen.getByRole('button', { name: /내보내기/i });
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(postSettingRes).not.toBeNull();
      expect(postSettingRes?.status).toBe(200);
      expect(
        settingHeaders['Idempotency-Key'] || settingHeaders['idempotency-key']
      ).toBeDefined();
      expect(exportRes).not.toBeNull();
      expect(exportRes?.status).toBe(200);
    });
  });
});
