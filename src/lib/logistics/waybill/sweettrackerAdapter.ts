import { WaybillAdapter, WaybillTrackTarget, TrackResult } from './adapter';
import { TrackingStatus } from './waybill';
import { getSweettrackerCarrierCode } from './sweettrackerCodes';

export function mapSweettrackerToTrackResult(json: unknown): TrackResult {
  if (!json || typeof json !== 'object') {
    return {
      status: 'UNKNOWN',
      status_text: 'JSON 응답 파싱 실패',
      checked_at: new Date(),
    };
  }

  const record = json as Record<string, any>;
  const rawDetails = Array.isArray(record.trackingDetails)
    ? record.trackingDetails
    : Array.isArray(record.details)
    ? record.details
    : Array.isArray(record.events)
    ? record.events
    : undefined;

  const isArray = Array.isArray(rawDetails);
  const hasSteps = isArray && rawDetails.length > 0;
  const lastDetail = hasSteps ? rawDetails[rawDetails.length - 1] : undefined;

  const lastDesc = String(
    lastDetail?.kind ??
      lastDetail?.status ??
      lastDetail?.description ??
      lastDetail?.remark ??
      lastDetail?.status_text ??
      ''
  );

  let status: TrackingStatus = 'UNKNOWN';

  // 상태 매핑 순서:
  // 1. 마지막 단계 설명에 '반송' 또는 '반품' -> RETURNED
  // 2. complete === true -> DELIVERED
  // 3. 마지막 level: 6 -> DELIVERED, 5 -> OUT_FOR_DELIVERY, 2~4 -> IN_TRANSIT, 1 -> REGISTERED
  // 4. 빈 배열·모르는 level -> UNKNOWN
  if (lastDesc.includes('반송') || lastDesc.includes('반품')) {
    status = 'RETURNED';
  } else if (record.complete === true) {
    status = 'DELIVERED';
  } else if (isArray && rawDetails.length === 0) {
    status = 'UNKNOWN';
  } else {
    const rawLevel = lastDetail?.level !== undefined ? lastDetail.level : record.level;
    const numLevel = rawLevel !== undefined && rawLevel !== null ? Number(rawLevel) : NaN;

    if (numLevel === 6) {
      status = 'DELIVERED';
    } else if (numLevel === 5) {
      status = 'OUT_FOR_DELIVERY';
    } else if (numLevel >= 2 && numLevel <= 4) {
      status = 'IN_TRANSIT';
    } else if (numLevel === 1) {
      status = 'REGISTERED';
    } else {
      status = 'UNKNOWN';
    }
  }

  const events: Array<{ time: string; location: string; status: string }> = (
    rawDetails || []
  ).map((step: any) => ({
    time: String(step.timeString ?? step.time ?? ''),
    location: String(step.where ?? step.location ?? ''),
    status: String(step.kind ?? step.status ?? step.status_text ?? ''),
  }));

  const defaultText =
    status === 'DELIVERED'
      ? '배달완료'
      : status === 'RETURNED'
      ? '반송'
      : status === 'OUT_FOR_DELIVERY'
      ? '배달출발'
      : status === 'IN_TRANSIT'
      ? '이동중'
      : status === 'REGISTERED'
      ? '접수/등록'
      : '조회미확인';

  const label =
    (hasSteps ? (lastDetail?.kind ?? lastDetail?.status_text ?? lastDetail?.status) : undefined) ??
    (typeof record.msg === 'string' && record.msg.trim() ? record.msg : undefined);

  const status_text = typeof label === 'string' && label.trim() ? label : defaultText;

  return {
    status,
    status_text,
    checked_at: new Date(),
    events: events.length > 0 ? events : undefined,
    raw: json,
  };
}

export function createSweettrackerAdapter(
  apiKey: string,
  fetchFn: typeof fetch = fetch
): WaybillAdapter {
  return {
    mode: 'api',
    async track(waybill: WaybillTrackTarget): Promise<TrackResult> {
      const rawNo = waybill.tracking_number || '';
      const cleanInvoice = String(rawNo).replace(/[^0-9a-zA-Z]/g, '');
      const tCode = getSweettrackerCarrierCode(waybill.carrier_code);

      if (!tCode) {
        return {
          status: 'UNKNOWN',
          status_text: '지원하지 않는 택배사 코드',
          checked_at: new Date(),
        };
      }

      if (!cleanInvoice || cleanInvoice.length < 8) {
        return {
          status: 'UNKNOWN',
          status_text: '유효하지 않은 운송장 번호',
          checked_at: new Date(),
        };
      }

      const params = new URLSearchParams({
        t_key: apiKey.trim(),
        t_code: tCode,
        t_invoice: cleanInvoice,
      });

      const url = `https://info.sweettracker.co.kr/api/v1/trackingInfo?${params.toString()}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);

      try {
        const res = await fetchFn(url, { signal: controller.signal });
        if (!res.ok) {
          return {
            status: 'UNKNOWN',
            status_text: `HTTP ${res.status}`,
            checked_at: new Date(),
          };
        }

        const json = await res.json();
        return mapSweettrackerToTrackResult(json);
      } catch (err: unknown) {
        const errName = err instanceof Error ? err.name : 'UnknownError';
        return {
          status: 'UNKNOWN',
          status_text: `조회 실패 (${errName})`,
          checked_at: new Date(),
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
