import React from 'react';

export type ShipmentFieldsValue = { incoterm: string; vessel_or_flight: string; shipped_on: string; arrived_on: string };
export const emptyShipmentFields: ShipmentFieldsValue = { incoterm: '', vessel_or_flight: '', shipped_on: '', arrived_on: '' };

export default function ShipmentFields({ t, values, onChange, disabled }: {
  t: (key: string) => string; values: ShipmentFieldsValue;
  onChange: (values: ShipmentFieldsValue) => void; disabled: boolean;
}) {
  return <div className="grid sm:grid-cols-2 gap-3">
    {([
      ['incoterm', t('인코텀즈'), 'text'], ['vessel_or_flight', t('선박·항공편'), 'text'],
      ['shipped_on', t('선적일'), 'date'], ['arrived_on', t('도착일'), 'date'],
    ] as const).map(([key, label, type]) => (
      <label key={key} className="block space-y-1">
        <span>{label}</span>
        <input type={type} value={values[key]} disabled={disabled} maxLength={type === 'text' ? 1000 : undefined}
          onChange={event => onChange({ ...values, [key]: event.target.value })} className="w-full min-h-[44px] px-3 border rounded" />
      </label>
    ))}
  </div>;
}
