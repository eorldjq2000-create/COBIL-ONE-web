"use client";

import React, { useState, useRef, useEffect } from "react";
import { MessageCircle, X, Send, User, Bot, HelpCircle, RefreshCw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

// 챗봇에 사용될 FAQ 데이터셋
const faqData = [
  {
    keywords: ["주문", "발주", "추가", "신청", "order"],
    question: "새로운 주문은 어떻게 추가하나요?",
    answer: "주문 관리(Orders) 메뉴에서 우측 상단의 '새 주문 추가' 버튼을 눌러 발주처와 품목을 입력하실 수 있습니다."
  },
  {
    keywords: ["바코드", "스캐너", "카메라", "스캔", "인식"],
    question: "바코드 스캐너는 어떻게 사용하나요?",
    answer: "아이템 관리 테이블이나 재고 등록 화면에서 '바코드 스캔' 아이콘을 누르면 카메라가 활성화되며 바코드를 즉시 인식하여 입력할 수 있습니다."
  },
  {
    keywords: ["결제", "빌링", "청구", "요금", "세금계산서"],
    question: "결제 및 청구 내역은 어디서 보나요?",
    answer: "결제 관리(Billing) 메뉴에서 지난 청구 내역, 결제 상태 및 세금계산서 발행 내역을 한눈에 확인하실 수 있습니다."
  },
  {
    keywords: ["직원", "권한", "스태프", "초대", "가입", "팀원"],
    question: "새로운 직원을 어떻게 초대하나요?",
    answer: "직원 관리(Staff) 메뉴에서 '직원 초대' 버튼을 클릭하고 이메일을 입력하시면, 해당 이메일로 가입 및 권한 부여 링크가 발송됩니다."
  },
  {
    keywords: ["거래처", "클라이언트", "업체", "등록", "고객사"],
    question: "새로운 거래처를 등록하고 싶어요.",
    answer: "거래처 관리(Clients) 메뉴에서 '거래처 추가' 버튼을 통해 사업자 정보와 담당자 연락처를 등록할 수 있습니다."
  },
  {
    keywords: ["알림", "공지", "노티", "메시지"],
    question: "시스템 공지나 알림은 어디서 확인하나요?",
    answer: "우측 상단의 종 모양(알림) 아이콘을 클릭하거나 시스템 공지(System Notices) 메뉴에서 최신 공지사항과 중요 알림을 확인할 수 있습니다."
  }
];

type Message = {
  id: string;
  type: "bot" | "user";
  text: string;
  isQuickReply?: boolean;
};

export default function FAQChatbot() {
    const { t } = useLanguage();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome-1",
      type: "bot",
      text: "안녕하세요! 코빌원 고객센터 챗봇입니다. 무엇을 도와드릴까요? 🤖"
    }
  ]);
  const [inputValue, setInputValue] = useState("");
  const [isFaqOpen, setIsFaqOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 스크롤을 항상 최하단으로 유지 (새 메시지가 올 때나 FAQ를 열/닫을 때 자동 스크롤)
  useEffect(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  }, [messages, isFaqOpen]);

  const handleQuickReply = (question: string, answer: string) => {
    setMessages((prev) => [
      ...prev,
      { id: Date.now().toString(), type: "user", text: question },
      { id: (Date.now() + 1).toString(), type: "bot", text: answer }
    ]);
    setIsFaqOpen(false);
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputValue.trim()) return;

    const userText = inputValue.trim();
    setInputValue("");
    setIsFaqOpen(false);

    // 유저 메시지 추가
    setMessages((prev) => [
      ...prev,
      { id: Date.now().toString(), type: "user", text: userText }
    ]);

    // 키워드 분석
    const lowerInput = userText.toLowerCase();
    
    let foundAnswer = null;
    for (const faq of faqData) {
      // 키워드 중 하나라도 포함되어 있으면 매칭
      if (faq.keywords.some(kw => lowerInput.includes(kw.toLowerCase()))) {
        foundAnswer = faq.answer;
        break;
      }
    }

    // 약간의 딜레이 후 봇 응답 추가
    setTimeout(() => {
      if (foundAnswer) {
        setMessages((prev) => [
          ...prev,
          { id: Date.now().toString(), type: "bot", text: foundAnswer }
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { 
            id: Date.now().toString(), 
            type: "bot", 
            text: "죄송합니다, 입력하신 내용에 대한 답변을 찾지 못했어요. 😢 더 자세한 문의는 고객센터 이메일(eorldjq2000@gmail.com)로 연락해 주시면 빠르게 도와드리겠습니다!" 
          }
        ]);
      }
    }, 500);
  };

  return (
    <div className="flex flex-col flex-1 w-full bg-white dark:bg-neutral-900 overflow-hidden">
      {/* 메시지 영역 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-neutral-50 dark:bg-neutral-950">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.type === "user" ? "justify-end" : "justify-start"} gap-2`}>
            {msg.type === "bot" && (
              <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-blue-600 dark:text-blue-300" />
              </div>
            )}
            
            <div className={`max-w-[75%] rounded-2xl p-3 text-sm shadow-sm ${
              msg.type === "user" 
                ? "bg-blue-600 text-white rounded-br-sm" 
                : "bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 border border-neutral-100 dark:border-neutral-700 rounded-bl-sm"
            }`}>
              {msg.text}
            </div>
          </div>
        ))}
        
        {/* 퀵 리플라이 (추천 질문) */}
        {messages.length === 1 ? (
          <div className="flex flex-col gap-2 mt-4 ml-10">
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1 flex items-center gap-1">
              <HelpCircle className="w-3 h-3" /> {t('자주 묻는 질문 (클릭)')}</p>
            {faqData.map((faq, idx) => (
              <button
                key={idx}
                onClick={() => handleQuickReply(faq.question, faq.answer)}
                className="text-left text-xs bg-white dark:bg-neutral-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded-xl px-3 py-2 transition-colors shadow-sm"
              >
                {faq.question}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2 mt-4 ml-10 mb-4">
            <button 
              onClick={() => {
                setIsFaqOpen(!isFaqOpen);
                setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
              }}
              className="text-xs text-neutral-500 dark:text-neutral-400 cursor-pointer flex items-center gap-1 self-start hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors bg-transparent border-none p-1 -ml-1 rounded-md"
            >
              <HelpCircle className="w-3 h-3" /> 
              {isFaqOpen ? "자주 묻는 질문 접기 ▲" : "자주 묻는 질문 펼치기 ▼"}
            </button>
            
            {isFaqOpen && faqData.map((faq, idx) => (
              <button
                key={idx}
                onClick={() => handleQuickReply(faq.question, faq.answer)}
                className="text-left text-xs bg-white dark:bg-neutral-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded-xl px-3 py-2 transition-colors shadow-sm animate-in fade-in slide-in-from-top-2"
              >
                {faq.question}
              </button>
            ))}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* 입력 영역 */}
      <form onSubmit={handleSendMessage} className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 flex gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMessages([{
            id: "welcome-1",
            type: "bot",
            text: "안녕하세요! 코빌원 고객센터 챗봇입니다. 무엇을 도와드릴까요? 🤖"
          }])}
          title={t('처음으로 (자주 묻는 질문 보기)')}
          className="p-3 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 rounded-xl hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors"
        >
          <RefreshCw className="w-5 h-5" />
        </button>
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={t('질문을 입력해주세요...')}
          className="flex-1 p-3 bg-neutral-100 dark:bg-neutral-800 border-none rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm dark:text-white"
        />
        <button 
          type="submit"
          disabled={!inputValue.trim()}
          className="p-3 bg-blue-600 text-white rounded-xl disabled:opacity-50 hover:bg-blue-700 transition-colors"
        >
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}
