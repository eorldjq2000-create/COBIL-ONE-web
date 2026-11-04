'use client';

import { useContext } from 'react';
import {
  ConfirmContext,
  defaultConfirmManager,
  type ConfirmFn,
  type ConfirmOptions,
} from './ConfirmProvider';

export type { ConfirmOptions, ConfirmFn };

export function useConfirm(): ConfirmFn {
  const context = useContext(ConfirmContext);
  return context?.confirm ?? defaultConfirmManager.confirm;
}

export default useConfirm;
