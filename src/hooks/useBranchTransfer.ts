'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import type { Product } from './branch-transfer/types';
import { useBranchTransferSubscriptions } from './branch-transfer/useBranchTransferSubscriptions';

export type { Branch, Product, TransferLog } from './branch-transfer/types';
export function useBranchTransfer() {
  const { appUser, currentViewBranchId } = useAuth();
  const { t } = useLanguage();
  const [fromBranch, setFromBranch] = useState('');
  const [toBranch, setToBranch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [transferAmount, setTransferAmount] = useState(0);
  const [logSearch, setLogSearch] = useState('');
  const [logMonth, setLogMonth] = useState(() => toKstDateString().slice(0, 7));
  const [logSortCol, setLogSortCol] = useState<'created_at' | 'product_name' | 'amount'>('created_at');
  const [logSortDir, setLogSortDir] = useState<'asc' | 'desc'>('desc');
  const { branches, logs } = useBranchTransferSubscriptions(appUser, currentViewBranchId, logMonth);
  const pending = async () => { toast.info(t('창고 간 재고 이동 요청은 준비 중입니다.')); };
  return {
    branches, fromBranch, setFromBranch, toBranch, setToBranch, searchTerm, setSearchTerm,
    products: [] as Product[], selectedProduct, setSelectedProduct, transferAmount, setTransferAmount,
    isSubmitting: false, logs, logSearch, setLogSearch, logMonth, setLogMonth, logSortCol, setLogSortCol,
    logSortDir, setLogSortDir, handleSearch: pending, executeTransfer: pending,
  };
}
