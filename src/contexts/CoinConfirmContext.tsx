"use client";

import React, { createContext, useContext, useState, ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Coins, AlertTriangle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { isLocalInstallMode } from "@/lib/local/localMode";

interface RequestData {
  amount: number;
  description: string;
}

interface CoinConfirmContextType {
  requestPayment: (amount: number, description: string) => Promise<boolean>;
}

const CoinConfirmContext = createContext<CoinConfirmContextType | undefined>(undefined);

export function useCoinConfirm() {
  const context = useContext(CoinConfirmContext);
  if (!context) {
    throw new Error("useCoinConfirm must be used within a CoinConfirmProvider");
  }
  return context;
}

export function CoinConfirmProvider({ children }: { children: ReactNode }) {
  const { appUser } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [requestData, setRequestData] = useState<RequestData | null>(null);
  const [resolver, setResolver] = useState<((value: boolean) => void) | null>(null);

  // 동적 잔액 바인딩 (서비스 크레딧 또는 AI 토큰 잔액)
  const currentBalance = appUser?.ai_token_balance || appUser?.serviceCredits || 0;
  const isInsufficient = requestData ? currentBalance < requestData.amount : false;

  const requestPayment = (amount: number, description: string): Promise<boolean> => {
    if (isLocalInstallMode()) {
      return Promise.resolve(true);
    }
    setRequestData({ amount, description });
    setIsOpen(true);
    return new Promise((resolve) => {
      setResolver(() => resolve);
    });
  };

  const handleConfirm = () => {
    if (resolver) resolver(true);
    closeModal();
  };

  const handleCancel = () => {
    if (resolver) resolver(false);
    closeModal();
  };

  const closeModal = () => {
    setIsOpen(false);
    setRequestData(null);
    setResolver(null);
  };

  return (
    <CoinConfirmContext.Provider value={{ requestPayment }}>
      {children}

      {!isLocalInstallMode() && (
      <Dialog open={isOpen} onOpenChange={(open) => !open && handleCancel()}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-destructive" />
              코인 결제 확인
            </DialogTitle>
            <DialogDescription>
              아래 작업을 진행하기 위해 코인이 차감됩니다. 진행하시겠습니까?
            </DialogDescription>
          </DialogHeader>

          {requestData && (
            <div className="grid gap-4 py-4">
              <div className="flex flex-col gap-2 p-4 bg-muted/50 rounded-lg">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">요청 작업</span>
                  <span className="font-medium text-foreground">{requestData.description}</span>
                </div>
                <div className="flex justify-between items-center text-sm border-t border-border pt-2 mt-2">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <Coins className="w-4 h-4" /> 차감 예정 코인
                  </span>
                  <span className="font-bold text-destructive">-{requestData.amount} 🪙</span>
                </div>
                <div className="flex justify-between items-center text-sm mt-1">
                  <span className="text-muted-foreground">결제 후 예상 잔액</span>
                  <span className="font-medium">
                    {currentBalance - requestData.amount} 🪙
                  </span>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={handleCancel}>
              취소
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleConfirm}
              disabled={isInsufficient}
            >
              {isInsufficient ? '잔액 부족' : '진행 및 결제'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      )}
    </CoinConfirmContext.Provider>
  );
}
