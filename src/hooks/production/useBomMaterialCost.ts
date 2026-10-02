"use client";

import { useCallback } from 'react';
import {
  computeBomMaterialCost,
  BomMaterialCostSummary,
  InventoryItemForCost,
} from '@/lib/production/bomMaterialCost';

export interface BomMaterialInputType {
  name: string;
  qty: number | string;
  unit?: string;
  sku_code?: string | null;
  sku?: string | null;
}

export interface BomWithMaterials {
  materials?: BomMaterialInputType[];
  [key: string]: unknown;
}

export function useBomMaterialCost(items: InventoryItemForCost[]) {
  const getBomCost = useCallback(
    (
      bomOrMaterials: BomWithMaterials | BomMaterialInputType[] | undefined | null
    ): BomMaterialCostSummary => {
      if (!bomOrMaterials) {
        return computeBomMaterialCost([], items || []);
      }

      const materials = Array.isArray(bomOrMaterials)
        ? bomOrMaterials
        : (bomOrMaterials.materials || []);

      return computeBomMaterialCost(materials, items || []);
    },
    [items]
  );

  return {
    getBomCost,
  };
}
