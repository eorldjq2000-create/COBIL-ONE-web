'use client';

import React, { useState } from 'react';
import { Bot, Send, User, Sparkles, ShieldCheck } from 'lucide-react';
import TraceableValue, { GroundingMetadata } from './TraceableValue';
import { useLanguage } from "@/contexts/LanguageContext";

interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  content: string;
  isProcessing?: boolean;
}

export default function AiAgentConsole() {
    const { t } = useLanguage();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      role: 'ai',
      content: '안녕하세요. 코빌원 통합 ERP 지능형 에이전트입니다. 재무 상태, 재고 수량, 원장 요약 등 궁금한 점을 말씀해주세요. (예: "이번 달 총매출 합계를 알려줘")',
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', content: input };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/ai/rag-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: userMsg.content })
      });
      
      const data = await res.json();
      
      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'ai',
        content: data.response
      };
      
      setMessages(prev => [...prev, aiMsg]);
    } catch (error) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'ai', content: '데이터 조회 중 시스템 오류가 발생했습니다.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  // 텍스트 내에서 TraceableValue를 렌더링하기 위한 파서 시뮬레이션
  const renderContentWithTracing = (content: string) => {
    // 실제 환경에서는 백엔드에서 AST/JSON 형태로 넘겨주거나 특정 특수 태그(예: <trace value="50000" ... />)를 파싱합니다.
    // 여기서는 하드코딩된 예시 문장 패턴을 감지하여 시뮬레이션합니다.
    
    if (content.includes('45,200,000')) {
      const parts = content.split('45,200,000');
      const mockMeta: GroundingMetadata = {
        tableName: 'JournalEntries',
        columnId: 'credit_amount (Sum)',
        timestamp: new Date().toISOString(),
        confidenceScore: 99.8
      };
      return (
        <span>
          {parts[0]}<TraceableValue value="45,200,000" metadata={mockMeta} />{parts[1]}
        </span>
      );
    }
    
    return content;
  };

  return (
    <div className="flex flex-col h-[500px] bg-white dark:bg-neutral-900 rounded-xl border border-indigo-100 dark:border-neutral-800 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-indigo-50 to-white dark:from-indigo-900/20 dark:to-neutral-900 border-b border-indigo-100 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-indigo-100 dark:bg-indigo-900/50 rounded-lg">
            <Bot className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="font-bold text-neutral-800 dark:text-neutral-100 text-sm">{t('코빌원 AI 에이전트')}</h3>
            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-green-500" /> {t('하이브리드 RAG (Hallucination-Free)')}</p>
          </div>
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`flex gap-3 max-w-[80%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${msg.role === 'user' ? 'bg-neutral-100 dark:bg-neutral-800' : 'bg-indigo-100 dark:bg-indigo-900/30'}`}>
                {msg.role === 'user' ? <User className="w-4 h-4 text-neutral-600 dark:text-neutral-400" /> : <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
              </div>
              <div className={`px-4 py-2.5 rounded-2xl text-sm ${msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-100 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200'}`}>
                {msg.role === 'ai' ? renderContentWithTracing(msg.content) : msg.content}
              </div>
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex justify-start">
            <div className="flex gap-3 max-w-[80%]">
              <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center">
                <Bot className="w-4 h-4 text-indigo-600 dark:text-indigo-400 animate-pulse" />
              </div>
              <div className="px-4 py-3 rounded-2xl bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-100 dark:border-neutral-800 flex items-center gap-1">
                <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-100 dark:border-neutral-800">
        <div className="relative flex items-center">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={t('ERP 데이터를 기반으로 질문을 입력하세요...')}
            className="w-full pl-4 pr-12 py-3 bg-neutral-50 dark:bg-neutral-800 border-none rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 dark:text-white"
            disabled={isLoading}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            className="absolute right-2 p-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-neutral-300 dark:disabled:bg-neutral-700 text-white rounded-lg transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
