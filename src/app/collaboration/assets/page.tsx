"use client";

import React, { useState } from "react";
import { Sparkles, Video, Image as ImageIcon, Play, Download, RefreshCw, Layers } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MediaAsset {
  id: string;
  title: string;
  type: "VIDEO" | "IMAGE";
  url: string;
  prompt: string;
  createdAt: string;
}

const INITIAL_ASSETS: MediaAsset[] = [
  {
    id: "asset-01",
    title: "스마트 창고 로봇 자동 입출고 시뮬레이션",
    type: "VIDEO",
    url: "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=800&q=80",
    prompt: "A high-tech automated warehouse with AGV robots picking inventory pallets, photorealistic, 4k",
    createdAt: "2026-07-22 15:30"
  },
  {
    id: "asset-02",
    title: "B2B 제품 파이프라인 3D 조감도",
    type: "IMAGE",
    url: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80",
    prompt: "Isometric 3D render of factory manufacturing line with smart IoT sensors, modern industrial design",
    createdAt: "2026-07-22 14:15"
  }
];

export default function MediaAssetsDashboardPage() {
  const { t } = useLanguage();
  const [assets, setAssets] = useState<MediaAsset[]>(INITIAL_ASSETS);
  const [generating, setGenerating] = useState(false);

  const handleGenerateMedia = () => {
    setGenerating(true);
    setTimeout(() => {
      setGenerating(false);
      alert(t('Google Flow MCP 파이프라인 연동: AI 신규 에셋이 자동 생성되었습니다.'));
    }, 1500);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded-md text-xs font-extrabold flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Google Flow & Veo AI
            </span>
          </div>
          <h1 className="text-2xl font-black text-neutral-900 dark:text-white">
            {t('AI 미디어 자산 대시보드')}
          </h1>
        </div>

        <button
          onClick={handleGenerateMedia}
          disabled={generating}
          className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl font-extrabold text-sm shadow-md transition disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
          <span>{generating ? t('AI 에셋 생성 중...') : t('신규 미디어 자동 생성')}</span>
        </button>
      </div>

      {/* Media Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {assets.map((item) => (
          <div key={item.id} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition">
            <div className="relative aspect-video bg-neutral-950 overflow-hidden group">
              <img src={item.url} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
              <div className="absolute inset-0 bg-neutral-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                {item.type === "VIDEO" ? (
                  <div className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center text-neutral-900 shadow-xl cursor-pointer">
                    <Play className="w-6 h-6 ml-1" />
                  </div>
                ) : (
                  <div className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center text-neutral-900 shadow-xl cursor-pointer">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                )}
              </div>
              <span className="absolute top-3 left-3 px-2.5 py-1 bg-neutral-900/80 backdrop-blur-md text-white text-xs font-bold rounded-lg border border-white/10">
                {item.type === "VIDEO" ? "🎬 VIDEO" : "🖼️ IMAGE"}
              </span>
            </div>

            <div className="p-4 space-y-2">
              <h3 className="font-bold text-neutral-900 dark:text-white text-base">{item.title}</h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono bg-neutral-100 dark:bg-neutral-800 p-2 rounded-lg truncate">
                Prompt: {item.prompt}
              </p>
              <div className="flex justify-between items-center pt-2 text-xs text-neutral-400 font-medium">
                <span>{item.createdAt}</span>
                <span className="text-indigo-600 dark:text-indigo-400 font-bold flex items-center gap-1 cursor-pointer hover:underline">
                  <Download className="w-3.5 h-3.5" />
                  {t('에셋 다운로드')}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
