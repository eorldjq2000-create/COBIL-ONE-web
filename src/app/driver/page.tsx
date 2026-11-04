import React from 'react';
import { connection } from 'next/server';

export default async function DriverPage() {
  await connection();
  return <main>Loading...</main>;
}
