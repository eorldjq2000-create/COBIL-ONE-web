"use client";

import { useState } from "react";
import { toast } from "sonner";

export function useSerialManager(setActionQty: (qty: number | "") => void) {
  const [availableSerials, setAvailableSerials] = useState<any[]>([]);
  const [selectedSerialsToSubtract, setSelectedSerialsToSubtract] = useState<string[]>([]);
  const [serialsToAdd, setSerialsToAdd] = useState<string[]>([]);
  const [inputSerial, setInputSerial] = useState("");

  const handleAddSerialTag = () => {
    const cleaned = inputSerial.trim();
    if (!cleaned) return;
    if (serialsToAdd.includes(cleaned)) {
      toast.warning("이미 추가된 시리얼 번호입니다.");
      return;
    }
    const updated = [...serialsToAdd, cleaned];
    setSerialsToAdd(updated);
    setActionQty(updated.length);
    setInputSerial("");
  };

  const handleRemoveSerialTag = (index: number) => {
    const updated = serialsToAdd.filter((_, i) => i !== index);
    setSerialsToAdd(updated);
    setActionQty(updated.length);
  };

  const handleToggleSubtractSerial = (serialNo: string) => {
    let updated: string[] = [];
    if (selectedSerialsToSubtract.includes(serialNo)) {
      updated = selectedSerialsToSubtract.filter(s => s !== serialNo);
    } else {
      updated = [...selectedSerialsToSubtract, serialNo];
    }
    setSelectedSerialsToSubtract(updated);
    setActionQty(updated.length);
  };

  const resetSerials = () => {
    setAvailableSerials([]);
    setSelectedSerialsToSubtract([]);
    setSerialsToAdd([]);
    setInputSerial("");
  };

  return {
    availableSerials,
    setAvailableSerials,
    selectedSerialsToSubtract,
    setSelectedSerialsToSubtract,
    serialsToAdd,
    setSerialsToAdd,
    inputSerial,
    setInputSerial,
    handleAddSerialTag,
    handleRemoveSerialTag,
    handleToggleSubtractSerial,
    resetSerials
  };
}
