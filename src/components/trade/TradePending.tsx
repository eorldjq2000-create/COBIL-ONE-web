import React from 'react';

export default function TradePending({ t, message }: { t: (key: string) => string; message: string }) {
  return <p role="status" className="p-4 border rounded-lg text-sm text-gray-600">{t(message)}</p>;
}
