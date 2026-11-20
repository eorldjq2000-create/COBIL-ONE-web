"use client";

import React, { useState, useRef, useEffect } from "react";
import { Send, Bot, HelpCircle, RefreshCw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { faqData, findFAQAnswer } from "./faq/faqData";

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
      text: "안녕하세요! 코빌원 고객센터 챗봇입니다. 무엇을 도와드릴까요? 🤖",
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [isFaqOpen, setIsFaqOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  }, [messages, isFaqOpen]);

  const handleQuickReply = (question: string, answer: string) => {
    setMessages((prev) => [
      ...prev,
      { id: Date.now().toString(), type: "user", text: question },
      { id: (Date.now() + 1).toString(), type: "bot", text: answer },
    ]);
    setIsFaqOpen(false);
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputValue.trim()) return;

    const userText = inputValue.trim();
    setInputValue("");
    setIsFaqOpen(false);

    setMessages((prev) => [
      ...prev,
      { id: Date.now().toString(), type: "user", text: userText },
    ]);

    const foundAnswer = findFAQAnswer(userText);

    setTimeout(() => {
      if (foundAnswer) {
        setMessages((prev) => [
          ...prev,
          { id: Date.now().toString(), type: "bot", text: foundAnswer },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now().toString(),
            type: "bot",
            text: "죄송합니다, 입력하신 내용에 대한 답변을 찾지 못했어요. 😢 더 자세한 문의는 고객센터 이메일(codingbuilder@cobil.kr)로 연락해 주시면 빠르게 도와드리겠습니다!",
          },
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

            <div
              className={`max-w-[75%] rounded-2xl p-3 text-sm shadow-sm ${
                msg.type === "user"
                  ? "bg-blue-600 text-white rounded-br-sm"
                  : "bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 border border-neutral-100 dark:border-neutral-700 rounded-bl-sm"
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {/* 퀵 리플라이 (추천 질문) */}
        {messages.length === 1 ? (
          <div className="flex flex-col gap-2 mt-4 ml-10">
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1 flex items-center gap-1">
              <HelpCircle className="w-3 h-3" /> {t('자주 묻는 질문 (클릭)')}
            </p>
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

            {isFaqOpen &&
              faqData.map((faq, idx) => (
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
          onClick={() =>
            setMessages([
              {
                id: "welcome-1",
                type: "bot",
                text: "안녕하세요! 코빌원 고객센터 챗봇입니다. 무엇을 도와드릴까요? 🤖",
              },
            ])
          }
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
