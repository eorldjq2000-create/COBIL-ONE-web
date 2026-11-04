'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

export interface ConfirmItem {
  id: number;
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

export interface ConfirmManager {
  getQueue: () => ConfirmItem[];
  getCurrent: () => ConfirmItem | null;
  subscribe: (listener: () => void) => () => void;
  confirm: ConfirmFn;
  resolveCurrent: (value: boolean) => void;
  handleEscape: () => void;
  handleEnter: () => void;
  reset: () => void;
}

export function createConfirmManager(): ConfirmManager {
  let queue: ConfirmItem[] = [];
  let listeners: Array<() => void> = [];
  let nextId = 1;

  const notify = () => {
    listeners.forEach((l) => l());
  };

  return {
    getQueue: () => queue,
    getCurrent: () => queue[0] ?? null,
    subscribe: (listener: () => void) => {
      listeners.push(listener);
      return () => {
        listeners = listeners.filter((l) => l !== listener);
      };
    },
    confirm: (input: ConfirmOptions | string) => {
      const options: ConfirmOptions =
        typeof input === 'string' ? { message: input } : input;
      return new Promise<boolean>((resolve) => {
        queue.push({ id: nextId++, options, resolve });
        notify();
      });
    },
    resolveCurrent: (value: boolean) => {
      if (queue.length === 0) return;
      const current = queue.shift()!;
      current.resolve(value);
      notify();
    },
    handleEscape: () => {
      if (queue.length === 0) return;
      const current = queue.shift()!;
      current.resolve(false);
      notify();
    },
    handleEnter: () => {
      if (queue.length === 0) return;
      const current = queue.shift()!;
      current.resolve(true);
      notify();
    },
    reset: () => {
      queue = [];
      listeners = [];
    },
  };
}

export const defaultConfirmManager = createConfirmManager();

export interface ConfirmContextType {
  confirm: ConfirmFn;
  manager: ConfirmManager;
}

export const ConfirmContext = createContext<ConfirmContextType>({
  confirm: defaultConfirmManager.confirm,
  manager: defaultConfirmManager,
});

export function ConfirmProvider({
  children,
  manager = defaultConfirmManager,
}: {
  children: ReactNode;
  manager?: ConfirmManager;
}) {
  const { t } = useLanguage();
  const current = useSyncExternalStore(
    manager.subscribe,
    manager.getCurrent,
    () => null
  );
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!current || typeof window === 'undefined') return;
    confirmBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        manager.handleEscape();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        manager.handleEnter();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [current, manager]);

  return (
    <ConfirmContext.Provider value={{ confirm: manager.confirm, manager }}>
      {children}
      {current && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            onClick={() => manager.resolveCurrent(false)}
          >
            <div
              role="document"
              className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
              onClick={(e) => e.stopPropagation()}
            >
              <h3
                id="confirm-dialog-title"
                className="text-base font-semibold text-neutral-900 dark:text-neutral-100"
              >
                {current.options.title ?? t('확인')}
              </h3>
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 whitespace-pre-line">
                {current.options.message}
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => manager.resolveCurrent(false)}
                  className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                >
                  {current.options.cancelText ?? t('취소')}
                </button>
                <button
                  ref={confirmBtnRef}
                  type="button"
                  onClick={() => manager.resolveCurrent(true)}
                  className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors ${
                    current.options.danger
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600'
                  }`}
                >
                  {current.options.confirmText ?? t('확인')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </ConfirmContext.Provider>
  );
}
