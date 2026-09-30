'use client';
// 부모에 transform·filter·overflow 가 있으면 fixed 창이 부모 영역에 갇혀 잘린다 — body 로 옮겨 그린다
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
export default function ModalPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
