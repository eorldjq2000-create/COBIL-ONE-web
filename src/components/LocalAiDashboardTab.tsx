"use client";

import { useState, type RefObject } from 'react';
import { useLocalAi } from '@/hooks/useLocalAi';
import AiSearchTab from '@/components/dashboard/AiSearchTab';
import type { MascotMood } from '@/components/dashboard/Mascot3D';
import type { AppUser } from '@/contexts/AuthContext';
import type { DashboardShortcut } from '@/app/[lang]/dashboard/components/dashboardTypes';
import { useMascotDrag } from '@/app/[lang]/dashboard/components/useMascotDrag';
import { useMascotMoodCycler } from '@/app/[lang]/dashboard/components/useMascotMoodCycler';
import { useMascotSearchReaction } from '@/app/[lang]/dashboard/components/useMascotSearchReaction';

interface WarehouseList {
  id?: string;
  list_name?: string;
  branch_id?: string;
}

export interface LocalAiDashboardTabProps {
  weather: { temp: number; status: string; location: string } | null;
  isSearching: boolean;
  setIsSearching: (val: boolean) => void;
  mascotBubble: string;
  setMascotBubble: (val: string) => void;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  matchedShortcuts: DashboardShortcut[];
  handleShortcutClick: (shortcut: DashboardShortcut) => void;
  appUser: AppUser | null;
  lists: WarehouseList[];
  fileInputRef: RefObject<HTMLInputElement | null>;
  t: (key: string) => string;
}

export default function LocalAiDashboardTab({
  weather,
  isSearching,
  setIsSearching,
  mascotBubble,
  setMascotBubble,
  searchQuery,
  setSearchQuery,
  matchedShortcuts,
  handleShortcutClick,
  appUser,
  lists,
  fileInputRef,
  t,
}: LocalAiDashboardTabProps) {
  const localAi = useLocalAi();
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle');
  const mascot = useMascotDrag(setMascotBubble);

  useMascotSearchReaction({
    searchQuery,
    matchedShortcuts,
    isAiActive: localAi.isAiActive,
    isGenerating: localAi.isGenerating,
    response: localAi.response,
    setIsSearching,
    setMascotMood,
    setMascotBubble,
  });

  useMascotMoodCycler({
    isDraggingMascot: mascot.isDraggingMascot,
    isSearching,
    isAiActive: localAi.isAiActive,
    t,
    setMascotMood,
    setMascotBubble,
  });

  return (
    <AiSearchTab
      weather={weather}
      isSearching={isSearching}
      mascotDrag={mascot.mascotDrag}
      dragContainerRef={mascot.dragContainerRef}
      handlePointerDown={mascot.handlePointerDown}
      handlePointerMove={mascot.handlePointerMove}
      handlePointerUp={mascot.handlePointerUp}
      mascotBubble={mascotBubble}
      mascotMood={mascotMood}
      isDraggingMascot={mascot.isDraggingMascot}
      fileInputRef={fileInputRef}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      matchedShortcuts={matchedShortcuts}
      handleShortcutClick={handleShortcutClick}
      appUser={appUser}
      localAi={localAi}
      lists={lists}
    />
  );
}
