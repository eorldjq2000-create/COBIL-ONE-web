import React from 'react';
import './globals.css';

export const metadata = { title: '404' };

export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold">404</h1>
        <p className="text-sm text-neutral-500">Page not found</p>
      </body>
    </html>
  );
}
