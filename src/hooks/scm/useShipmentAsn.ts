'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useAuth } from '@/contexts/AuthContext';
import { canViewEdi, canShipEdi } from '@/components/SCM/edi/ediAccess.logic';
import {
  fetchShipments,
  fetchEdiPartners,
} from '@/components/sales/frames/SalesShipmentFrame.parts';
import {
  buildShipmentAsnRows,
  type ShipmentAsnRow,
} from '@/components/sales/frames/shipmentAsnRows.logic';

export function useShipmentAsn() {
  const { appUser } = useAuth();
  const isMounted = useRef(true);

  const [rows, setRows] = useState<ShipmentAsnRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    const cc = appUser?.company_code;
    if (!cc) {
      if (isMounted.current) {
        setRows([]);
        setLoading(false);
        setError(null);
      }
      return;
    }

    if (isMounted.current) {
      setLoading(true);
      setError(null);
    }

    const canView = canViewEdi(appUser);
    const canShip = canShipEdi(appUser);

    try {
      const [shipRes, partnerRes] = await Promise.all([
        fetchShipments(apiFetch),
        canView
          ? fetchEdiPartners(apiFetch)
          : Promise.resolve({ ok: true, status: 200, data: { partners: [] }, code: null }),
      ]);

      if (!isMounted.current) return;

      if (!shipRes.ok) {
        setError(shipRes.code || 'INTERNAL_ERROR');
        setLoading(false);
        return;
      }

      const shipments = Array.isArray(shipRes.data?.shipments) ? shipRes.data.shipments : [];
      const partners = (partnerRes.ok && Array.isArray(partnerRes.data?.partners))
        ? partnerRes.data.partners
        : [];

      const built = buildShipmentAsnRows(shipments, partners, canShip);
      setRows(built);
      setError(null);
    } catch {
      if (isMounted.current) {
        setError('NETWORK_ERROR');
      }
    } finally {
      if (isMounted.current) {
        setLoading(false);
      }
    }
  }, [appUser]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return {
    rows,
    loading,
    error,
    reload: loadData,
  };
}
