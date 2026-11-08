'use client';

import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import PartiesPanel from './clients/PartiesPanel';

export default function ClientsContent() {
  return <WarehouseScopeBoundary><PartiesPanel /></WarehouseScopeBoundary>;
}
