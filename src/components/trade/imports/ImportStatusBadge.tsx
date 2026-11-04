'use client';

import React from 'react';
import type { ImportShipmentStatus } from './types';

interface ImportStatusBadgeProps {
  status: ImportShipmentStatus;
  t: (key: string) => string;
}

export default function ImportStatusBadge({ status, t }: ImportStatusBadgeProps) {
  let color = 'bg-gray-100 text-gray-700 border-gray-200';
  let label = t('발주완료');

  switch (status) {
    case 'ORDERED':
      color = 'bg-blue-50 text-blue-700 border-blue-200';
      label = t('발주완료');
      break;
    case 'SHIPPED':
      color = 'bg-indigo-50 text-indigo-700 border-indigo-200';
      label = t('선적완료');
      break;
    case 'ARRIVED':
      color = 'bg-amber-50 text-amber-700 border-amber-200';
      label = t('도착완료');
      break;
    case 'CLEARED':
      color = 'bg-teal-50 text-teal-700 border-teal-200';
      label = t('통관완료');
      break;
    case 'RECEIVED':
      color = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      label = t('입고완료');
      break;
    case 'CLOSED':
      color = 'bg-purple-50 text-purple-700 border-purple-200';
      label = t('정산마감');
      break;
    default:
      break;
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${color}`}
    >
      {label}
    </span>
  );
}
