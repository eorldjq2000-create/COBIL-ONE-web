"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Menu, Edit3, Check, Lock, ChevronRight, LayoutDashboard, Package, Truck, Factory, Briefcase, Users, FileSignature, Layers } from 'lucide-react';
import Link from 'next/link';
import { auth, db } from '@/lib/firebase';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { useMobileDashboardStats } from '@/hooks/useMobileDashboardStats';
import { useOfflineSyncQueue } from '@/hooks/useOfflineSyncQueue';
import { onAuthStateChanged } from 'firebase/auth';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';

// Dummy subscription data (in reality, fetched from user context/company doc)
const MOCK_SUBSCRIBED_MODULES = ['finance', 'sales', 'warehouse', 'production', 'approval'];

// Definition of all 8 core modules
const MODULES_DEF = [
  { id: 'finance', icon: Briefcase, titleKey: '스마트 회계 & 자금', value: '₩1,245,000,000', labelKey: '당월 누적 매출액', color: 'from-blue-500/20 to-blue-600/10' },
  { id: 'sales', icon: LayoutDashboard, titleKey: '영업 및 수주', value: '24', labelKey: '진행중인 건', color: 'from-emerald-500/20 to-emerald-600/10' },
  { id: 'warehouse', icon: Package, titleKey: '창고 및 재고', value: '12', labelKey: '부족 알림', color: 'from-orange-500/20 to-orange-600/10' },
  { id: 'production', icon: Factory, titleKey: 'MES 공정제어', value: '98%', labelKey: '가동률', color: 'from-purple-500/20 to-purple-600/10' },
  { id: 'scm', icon: Truck, titleKey: '스마트 SCM & 물류', value: '4', labelKey: '배송 중', color: 'from-cyan-500/20 to-cyan-600/10' },
  { id: 'hr', icon: Users, titleKey: '인사 & 급여대장', value: '3', labelKey: '연차 결재', color: 'from-rose-500/20 to-rose-600/10' },
  { id: 'approval', icon: FileSignature, titleKey: '스마트 결재 라인', value: '7', labelKey: '승인 대기', color: 'from-indigo-500/20 to-indigo-600/10' },
  { id: 'collab', icon: Layers, titleKey: '협업 목록', value: '2', labelKey: '신규 메시지', color: 'from-pink-500/20 to-pink-600/10' },
];

export default function MobileDashboard() {
  const { t } = useLanguage();
  
  // State for Jiggle Edit Mode
  const [isEditing, setIsEditing] = useState(false);
  
  // State for Layout Preferences
  const [layoutOrder, setLayoutOrder] = useState<string[]>([]);
  const [hiddenModules, setHiddenModules] = useState<Record<string, boolean>>({});
  
  const { enqueueAction, isOnline } = useOfflineSyncQueue();

  useEffect(() => {
    // Load preferences from localStorage first (0ms render)
    const savedOrder = localStorage.getItem('cobil_mobile_layout_order');
    const savedHidden = localStorage.getItem('cobil_mobile_layout_hidden');
    
    const subscribed = MODULES_DEF.filter(m => MOCK_SUBSCRIBED_MODULES.includes(m.id)).map(m => m.id);
    
    if (savedOrder) {
      setLayoutOrder(JSON.parse(savedOrder));
    } else {
      setLayoutOrder(subscribed);
    }
    if (savedHidden) {
      setHiddenModules(JSON.parse(savedHidden));
    }

    // Then sync with Firestore if logged in
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const docRef = doc(db, 'Users', user.uid, 'preferences', 'mobileLayout');
          const snap = await getDoc(docRef);
          if (snap.exists()) {
            const data = snap.data();
            // In a real app, compare updated timestamps to decide whether to use local or remote.
            // For now, we sync remote to local.
            if (data.layoutOrder) {
              setLayoutOrder(data.layoutOrder);
              localStorage.setItem('cobil_mobile_layout_order', JSON.stringify(data.layoutOrder));
            }
            if (data.hiddenModules) {
              setHiddenModules(data.hiddenModules);
              localStorage.setItem('cobil_mobile_layout_hidden', JSON.stringify(data.hiddenModules));
            }
          }
        } catch (error) {
          console.error("Firestore sync error:", error);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const savePreferences = async (newOrder: string[], newHidden: Record<string, boolean>) => {
    localStorage.setItem('cobil_mobile_layout_order', JSON.stringify(newOrder));
    localStorage.setItem('cobil_mobile_layout_hidden', JSON.stringify(newHidden));
    setLayoutOrder(newOrder);
    setHiddenModules(newHidden);

    if (auth.currentUser) {
      const data = {
        layoutOrder: newOrder,
        hiddenModules: newHidden,
      };

      if (!isOnline) {
        // 네트워크가 끊겼을 때 로컬 IndexedDB 큐에 오프라인 트랜잭션 적재 (마인드맵 아키텍처)
        await enqueueAction({
          type: "SET",
          collectionName: `Users/${auth.currentUser.uid}/preferences`,
          docId: "mobileLayout",
          data: data
        });
      } else {
        try {
          const docRef = doc(db, 'Users', auth.currentUser.uid, 'preferences', 'mobileLayout');
          await setDoc(docRef, { ...data, updatedAt: serverTimestamp() }, { merge: true });
        } catch (error) {
          console.error("Firestore save error:", error);
        }
      }
    }
  };

  const toggleHide = (id: string) => {
    const newHidden = { ...hiddenModules, [id]: !hiddenModules[id] };
    savePreferences(layoutOrder, newHidden);
  };

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(layoutOrder);
    // Adjust logic if missing modules are inserted dynamically, but layoutOrder is our source of truth
    // Here we just reorder layoutOrder directly
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);
    savePreferences(items, hiddenModules);
  };

  // Ensure we only render modules that are both SUBSCRIBED and NOT HIDDEN (unless in edit mode)
  const renderableModules = layoutOrder
    .map(id => MODULES_DEF.find(m => m.id === id)!)
    .filter(Boolean)
    .filter(m => MOCK_SUBSCRIBED_MODULES.includes(m.id));

  // Also gather subscribed modules that are missing from layoutOrder (in case of new subscriptions)
  const missingModules = MODULES_DEF
    .filter(m => MOCK_SUBSCRIBED_MODULES.includes(m.id) && !layoutOrder.includes(m.id));
  
  const allActiveModules = [...renderableModules, ...missingModules];

  return (
    <div className="min-h-full pb-8">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-[#030304]/80 backdrop-blur-md px-5 py-4 flex items-center justify-between border-b border-white/5">
        <Menu className="w-6 h-6 text-gray-300" />
        <h1 className="text-xl font-bold font-jakarta tracking-tight text-white">COBIL-ONE</h1>
        <button 
          onClick={() => setIsEditing(!isEditing)}
          className="p-2 -mr-2 bg-white/5 rounded-full hover:bg-white/10 transition-colors"
        >
          {isEditing ? <Check className="w-5 h-5 text-blue-400" /> : <Edit3 className="w-5 h-5 text-gray-400" />}
        </button>
      </header>

      {/* Main Content (SnapScroll / Bento Grid) */}
      <div className="p-5 space-y-4">
        
        {/* Dynamic Bento Cards */}
        <DragDropContext onDragEnd={onDragEnd}>
          <Droppable droppableId="mobile-dashboard">
            {(provided) => (
              <div 
                className="grid grid-cols-2 gap-4"
                {...provided.droppableProps}
                ref={provided.innerRef}
              >
                {allActiveModules.map((mod, index) => {
                  const isHidden = hiddenModules[mod.id];
                  if (isHidden && !isEditing) return null; // Hide in view mode if hidden

                  // First item (Finance usually) gets full width hero treatment
                  const isHero = index === 0 && !isEditing;

                  return (
                    <Draggable key={mod.id} draggableId={mod.id} index={index} isDragDisabled={!isEditing}>
                      {(providedDraggable) => (
                        <div
                          ref={providedDraggable.innerRef}
                          {...providedDraggable.draggableProps}
                          {...providedDraggable.dragHandleProps}
                          className={`${isHero ? 'col-span-2' : 'col-span-1'}`}
                          style={{
                            ...providedDraggable.draggableProps.style,
                            // Ensure grid spans work during drag (dnd can sometimes mess up grid sizing)
                          }}
                        >
                          <ModuleCard 
                            mod={mod} 
                            isHero={isHero} 
                            isEditing={isEditing} 
                            isHidden={isHidden} 
                            toggleHide={toggleHide} 
                          />
                        </div>
                      )}
                    </Draggable>
                  );
                })}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>

      </div>
    </div>
  );
}

// Separate component for Intersection Observer & SWR Lazy Fetching
function ModuleCard({ mod, isHero, isEditing, isHidden, toggleHide }: { mod: any, isHero: boolean, isEditing: boolean, isHidden: boolean, toggleHide: (id: string) => void }) {
  const { t } = useLanguage();
  const cardRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
        } else {
          setInView(false); // Suspend fetching when out of view
        }
      },
      { threshold: 0.1 }
    );
    if (cardRef.current) observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, []);

  // Use SWR Hook only if in view
  const { value, isLoading } = useMobileDashboardStats(mod.id, inView);
  const Icon = mod.icon;

  return (
    <div 
      ref={cardRef}
      className={`relative group rounded-3xl p-5 border border-white/10 overflow-hidden transition-all duration-300 h-full
        ${isEditing ? 'animate-pulse ring-2 ring-blue-500/50 scale-[0.98] cursor-grab active:cursor-grabbing' : ''}
        ${isHidden ? 'opacity-40 grayscale' : ''}
      `}
      style={{
        background: 'rgba(255, 255, 255, 0.05)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${mod.color} opacity-30`} />

      <div className="relative z-10 flex flex-col h-full justify-between gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-white/10 rounded-xl">
              <Icon className="w-5 h-5 text-white" />
            </div>
            <span className="font-medium text-sm text-gray-200">{t(mod.titleKey)}</span>
          </div>
          {isHero && <ChevronRight className="w-5 h-5 text-gray-500" />}
        </div>

        <div>
          <div className="text-gray-400 text-xs font-geist mb-1">{t(mod.labelKey)}</div>
          <div className={`font-jakarta font-bold text-white ${isHero ? 'text-4xl' : 'text-2xl'}`}>
            {isLoading ? (
              <div className={`bg-white/20 rounded animate-pulse w-3/4 ${isHero ? 'h-10' : 'h-8'}`} />
            ) : (
              value || mod.value
            )}
          </div>
        </div>
      </div>

      {isEditing && (
        <div className="absolute inset-0 z-20 bg-black/40 flex items-center justify-center">
          <button 
            onClick={() => toggleHide(mod.id)}
            className="px-4 py-2 bg-white/10 rounded-full text-white text-sm font-medium backdrop-blur-md border border-white/20"
          >
            {isHidden ? t('보이기') : t('숨기기')}
          </button>
        </div>
      )}
    </div>
  );
}
