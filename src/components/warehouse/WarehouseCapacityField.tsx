'use client';

import { WarehousePending } from './WarehouseDataState';

export default function WarehouseCapacityField(_props: { listId: string; appUser: unknown }) {
  return <WarehousePending label="창고 용량 설정·검증은 준비 중입니다." />;
}
