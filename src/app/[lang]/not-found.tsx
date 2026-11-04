import React from 'react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
      <h2 className="text-2xl font-bold">404</h2>
      <p className="text-sm text-neutral-500 mb-4">Page not found</p>
      <Link href="/">Home</Link>
    </div>
  );
}
