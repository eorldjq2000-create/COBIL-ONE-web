import React from 'react';
import { connection } from 'next/server';
import DriverDeliveryView from './components/DriverDeliveryView';

export default async function DriverPage(props: {
  searchParams?: Promise<{ token?: string }>;
}) {
  await connection();
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const token = searchParams?.token || '';

  return (
    <main className="min-h-screen bg-neutral-100 py-6 px-3 sm:px-6">
      <DriverDeliveryView token={token} />
    </main>
  );
}
