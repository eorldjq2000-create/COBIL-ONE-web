'use client';

import MasterItemsPanel from '@/components/warehouse/MasterItemsPanel';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';

export default function MasterItemsContent() {
  return <WarehouseScopeBoundary><MasterItemsPanel /></WarehouseScopeBoundary>;
}
