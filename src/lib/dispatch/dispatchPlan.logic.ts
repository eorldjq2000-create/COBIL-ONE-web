export const STOP_INPUT_FIELDS = [
  'shipment_id', 'address', 'address_detail', 'receiver_phone',
  'lat', 'lng', 'weight_kg', 'weight_unknown_count',
] as const;

export interface StopWeightResult {
  weight_kg: number;
  unknown_count: number;
}

export function computeStopWeight(
  items?: Array<{ item_id?: string; itemId?: string; qty?: number; quantity?: number }>,
  itemDocs?: Record<string, { unit_weight_kg?: number | null }> | Map<string, { unit_weight_kg?: number | null }>
): StopWeightResult {
  if (!items || !Array.isArray(items) || items.length === 0) {
    return { weight_kg: 0, unknown_count: 0 };
  }
  let totalWeight = 0;
  let unknownCount = 0;

  for (const item of items) {
    const id = item.item_id || item.itemId;
    const rawQty = item.qty ?? item.quantity ?? 1;
    const qty = typeof rawQty === 'number' && !isNaN(rawQty) && rawQty > 0 ? rawQty : 1;

    let doc: { unit_weight_kg?: number | null } | undefined;
    if (itemDocs) {
      if (itemDocs instanceof Map) {
        doc = id ? itemDocs.get(id) : undefined;
      } else if (id && typeof itemDocs === 'object') {
        doc = itemDocs[id];
      }
    }

    const unitWeight = doc?.unit_weight_kg;
    if (typeof unitWeight === 'number' && !isNaN(unitWeight) && unitWeight >= 0) {
      totalWeight += qty * unitWeight;
    } else {
      unknownCount += 1;
    }
  }

  return {
    weight_kg: Math.round(totalWeight * 1000) / 1000,
    unknown_count: unknownCount,
  };
}

export function filterUnassigned<T extends { dispatch_sheet_id?: unknown; delivery_method?: unknown; tracking_number?: unknown }>(
  shipments: T[]
): T[] {
  if (!Array.isArray(shipments)) return [];
  return shipments.filter((s) => !s.dispatch_sheet_id && s.delivery_method !== 'PARCEL' && !s.tracking_number);
}

export function nextSheetNo(date: string, count: number): string {
  const normDate = date.replace(/-/g, '');
  const seqStr = String(count).padStart(2, '0');
  return `DS-${normDate}-${seqStr}`;
}

export function summarizeItems(items?: Array<{ item_name?: string; item_id?: string; quantity?: number; qty?: number }>): string {
  if (!items || !Array.isArray(items) || items.length === 0) return '';
  const first = items[0];
  const name = first.item_name || first.item_id || '품목';
  if (items.length === 1) return name;
  return `${name} 외 ${items.length - 1}건`;
}

export interface PlanSheetSaveResult {
  stops: any[];
  addedShipmentIds: string[];
  removedShipmentIds: string[];
  total_weight_kg: number;
  unknown_count: number;
  warnings: string[];
}

export function planSheetSave(
  sheet: { status?: string; vehicle_snapshot?: { max_load_kg?: number | null }; stops?: any[] },
  prevStops: any[] = [],
  nextStops: any[] = [],
  addedShipmentFields: Record<string, any> = {}
): PlanSheetSaveResult {
  if (!Array.isArray(nextStops)) {
    throw Object.assign(new Error('정차 목록 형식이 올바르지 않습니다.'), { status: 400 });
  }
  if (nextStops.length > 60) {
    throw Object.assign(new Error('정차 목록은 최대 60곳까지 등록할 수 있습니다.'), { status: 400 });
  }

  const seenShipments = new Set<string>();
  for (const stop of nextStops) {
    const sid = stop.shipment_id;
    if (!sid || typeof sid !== 'string') {
      throw Object.assign(new Error('출하 ID가 누락되었습니다.'), { status: 400 });
    }
    if (seenShipments.has(sid)) {
      throw Object.assign(new Error('동일한 출하가 중복으로 등록되었습니다.'), { status: 400 });
    }
    seenShipments.add(sid);
  }

  if (sheet?.status === 'RELEASED') {
    prevStops.forEach((prevStop, prevIdx) => {
      const pStatus = prevStop.status;
      if (pStatus === 'DONE' || pStatus === 'FAILED') {
        const nextStopAtIdx = nextStops[prevIdx];
        if (!nextStopAtIdx || nextStopAtIdx.shipment_id !== prevStop.shipment_id) {
          throw Object.assign(
            new Error('출발한 배차표의 완료 또는 실패 정차는 위치를 변경하거나 제거할 수 없습니다.'),
            { status: 400 }
          );
        }
      }
    });

    const prevIds = new Set(prevStops.map((s) => s.shipment_id));
    for (const stop of nextStops) {
      if (!prevIds.has(stop.shipment_id)) {
        throw Object.assign(
          new Error('출발한 배차표에는 새 출하를 추가할 수 없습니다.'),
          { status: 400 }
        );
      }
    }
  }

  const prevIds = prevStops.map((s) => s.shipment_id);
  const nextIds = nextStops.map((s) => s.shipment_id);
  const nextIdSet = new Set(nextIds);
  const prevIdSet = new Set(prevIds);

  const addedShipmentIds = nextIds.filter((id) => !prevIdSet.has(id));
  const removedShipmentIds = prevIds.filter((id) => !nextIdSet.has(id));

  let totalWeight = 0;
  let totalUnknown = 0;

  const stops = nextStops.map((stop, idx) => {
    const prevMatch = prevStops.find((p) => p.shipment_id === stop.shipment_id);
    const weight_kg = typeof stop.weight_kg === 'number' ? stop.weight_kg : (prevMatch?.weight_kg || 0);
    const unknown_count = typeof stop.weight_unknown_count === 'number' ? stop.weight_unknown_count : (prevMatch?.weight_unknown_count || 0);

    totalWeight += weight_kg;
    totalUnknown += unknown_count;

    const filteredStop: Record<string, any> = {};
    for (const key of STOP_INPUT_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(stop, key) && stop[key] !== undefined) {
        filteredStop[key] = stop[key];
      }
    }

    const addedMeta = !prevMatch && addedShipmentFields ? addedShipmentFields[stop.shipment_id] : null;
    const newStopDisplay = prevMatch
      ? {}
      : {
          client_id: addedMeta?.client_id ?? null,
          client_name: addedMeta?.client_name ?? null,
          shipment_no: addedMeta?.shipment_no ?? null,
          items_summary: addedMeta?.items_summary ?? null,
        };

    return {
      ...(prevMatch || {}),
      ...newStopDisplay,
      ...filteredStop,
      seq: idx + 1,
      weight_kg,
      weight_unknown_count: unknown_count,
      status: prevMatch?.status || 'PENDING',
    };
  });

  const warnings: string[] = [];
  const maxLoad = sheet?.vehicle_snapshot?.max_load_kg;
  if (typeof maxLoad === 'number' && maxLoad > 0 && totalWeight > maxLoad) {
    warnings.push('OVERLOAD');
  }

  return {
    stops,
    addedShipmentIds,
    removedShipmentIds,
    total_weight_kg: Math.round(totalWeight * 1000) / 1000,
    unknown_count: totalUnknown,
    warnings,
  };
}
