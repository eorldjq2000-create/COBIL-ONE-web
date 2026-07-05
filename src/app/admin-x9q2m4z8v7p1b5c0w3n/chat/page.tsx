"use client";

import { useEffect, useState, useRef } from "react";
import { auth, db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, getDocs, where, doc, updateDoc, arrayUnion, Timestamp, limit } from "firebase/firestore";
import { Send, MessageSquare, Search, Calendar, RefreshCcw } from "lucide-react";
import { toast } from "sonner";

interface AdminMessage {
  id: string;
  text: string;
  sender_uid: string;
  sender_name: string;
  sender_email: string;
  read_by: string[];
  created_at: { toDate?: () => Date } | null;
}

export default function AdminChatPage() {
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [totalAdmins, setTotalAdmins] = useState(1);
  const [currentUser, setCurrentUser] = useState<{uid: string, email: string | null, displayName: string} | null>(null);
  
  // 검색 및 날짜 필터링 상태
  const [searchMode, setSearchMode] = useState<'daily' | 'global'>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [searchQuery, setSearchQuery] = useState("");
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  // 현재 접속한 관리자 정보 설정 및 총 관리자 수 계산
  useEffect(() => {
    const fetchAdminInfo = async () => {
      const user = auth.currentUser;
      if (user) {
        setCurrentUser({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || user.email?.split("@")[0] || "관리자"
        });
      }

      try {
        const usersRef = collection(db, "Users");
        const q = query(usersRef, where("role", "==", "admin"));
        const snapshot = await getDocs(q);
        setTotalAdmins(Math.max(snapshot.size, 1));
      } catch (error) {
        console.error("Failed to fetch admins:", error);
      }
    };
    
    const timer = setTimeout(() => {
      fetchAdminInfo();
    }, 1000);

    return () => clearTimeout(timer);
  }, []);

  // 메시지 리스너 연결 (모드에 따라 동적 쿼리)
  useEffect(() => {
    if (!currentUser) return;

    const chatsRef = collection(db, "AdminChats");
    let q;

    if (searchMode === 'daily') {
      // 선택된 날짜의 자정부터 다음날 자정 전까지
      const start = new Date(selectedDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(selectedDate);
      end.setHours(23, 59, 59, 999);

      q = query(
        chatsRef, 
        where("created_at", ">=", Timestamp.fromDate(start)),
        where("created_at", "<=", Timestamp.fromDate(end)),
        orderBy("created_at", "asc")
      );
    } else {
      // 전체 검색 모드: 최신 1000개만 가져옴 (속도/비용 최적화)
      q = query(chatsRef, orderBy("created_at", "desc"), limit(1000));
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let msgs: AdminMessage[] = [];
      const unreadDocIds: string[] = [];

      snapshot.forEach((doc) => {
        const data = doc.data();
        const msg = { id: doc.id, ...data } as AdminMessage;
        msgs.push(msg);

        // 내가 읽지 않은 메시지 수집 (단, 과거 내역 검색 중일 땐 자동 읽음 처리 방지할 수 있으나 편의상 일괄 처리)
        if (msg.read_by && !msg.read_by.includes(currentUser.uid)) {
          unreadDocIds.push(doc.id);
        }
      });

      // 전체 모드일 때는 desc로 가져왔으므로 다시 asc로 뒤집어줌
      if (searchMode === 'global') {
        msgs = msgs.reverse();
      }

      setMessages(msgs);
      
      // 검색 중이 아닐 때만 자동 스크롤
      if (!searchQuery) {
        scrollToBottom();
      }

      // 내가 안 읽은 메시지 읽음 처리
      if (unreadDocIds.length > 0) {
        unreadDocIds.forEach(async (docId) => {
          try {
            await updateDoc(doc(db, "AdminChats", docId), {
              read_by: arrayUnion(currentUser.uid)
            });
          } catch (err) {
            console.error("Failed to update read status:", err);
          }
        });
      }
    });

    return () => unsubscribe();
  }, [currentUser, searchMode, selectedDate]);

  const scrollToBottom = () => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !currentUser) return;

    // 만약 과거 날짜를 보고 있거나 전체 검색 모드라면 오늘 날짜 모드로 강제 복귀 후 전송
    const todayStr = new Date().toISOString().split('T')[0];
    if (searchMode === 'global' || selectedDate !== todayStr) {
      setSearchMode('daily');
      setSelectedDate(todayStr);
      setSearchQuery("");
    }

    const textToSend = inputText;
    setInputText("");

    try {
      await addDoc(collection(db, "AdminChats"), {
        text: textToSend,
        sender_uid: currentUser.uid,
        sender_name: currentUser.displayName,
        sender_email: currentUser.email,
        read_by: [currentUser.uid],
        created_at: serverTimestamp()
      });
      scrollToBottom();
    } catch (error) {
      console.error("Failed to send message:", error);
      toast.error("메시지 전송에 실패했습니다.");
    }
  };

  const formatTime = (timestamp: { toDate?: () => Date } | number | string | null, includeDate = false) => {
    if (!timestamp) return "";
    const date = (timestamp as any).toDate ? (timestamp as any).toDate() : new Date(timestamp as any);
    
    if (includeDate) {
      return date.toLocaleDateString("ko-KR", { month: "short", day: "numeric" }) + " " + date.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
    }
    return date.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
  };

  // 클라이언트 사이드 검색 필터링
  const filteredMessages = messages.filter(msg => 
    msg.text.toLowerCase().includes(searchQuery.toLowerCase()) || 
    msg.sender_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-[calc(100vh-2rem)] max-w-4xl mx-auto bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-700 overflow-hidden m-4">
      
      {/* Header & Toolbars */}
      <div className="bg-white dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 flex flex-col flex-shrink-0">
        <div className="h-16 flex items-center justify-between px-6">
          <div className="flex items-center">
            <MessageSquare className="w-6 h-6 text-indigo-600 mr-3" />
            <div>
              <h1 className="font-bold text-gray-800 dark:text-gray-100 text-lg">관리자 사내톡</h1>
              <p className="text-xs text-gray-500 dark:text-gray-400">참여자: {totalAdmins}명</p>
            </div>
          </div>
          
          <div className="flex bg-gray-100 dark:bg-neutral-800/50 p-1 rounded-lg">
            <button
              onClick={() => { setSearchMode('daily'); setSearchQuery(""); }}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${searchMode === 'daily' ? 'bg-white dark:bg-neutral-900 shadow-sm text-indigo-700' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'}`}
            >
              당일 검색
            </button>
            <button
              onClick={() => { setSearchMode('global'); setSearchQuery(""); }}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${searchMode === 'global' ? 'bg-white dark:bg-neutral-900 shadow-sm text-indigo-700' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'}`}
            >
              전체 검색
            </button>
          </div>
        </div>

        <div className="h-14 bg-gray-50 dark:bg-neutral-800 flex items-center px-6 gap-4 border-t border-gray-100 dark:border-neutral-800">
          {searchMode === 'daily' && (
            <div className="flex items-center bg-white dark:bg-neutral-900 border border-gray-300 rounded-lg px-3 py-1.5 shadow-sm">
              <Calendar className="w-4 h-4 text-gray-400 mr-2" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-sm text-gray-700 dark:text-gray-300 focus:outline-none bg-transparent"
              />
              <button 
                onClick={() => setSelectedDate(new Date().toISOString().split('T')[0])}
                className="ml-3 text-xs text-indigo-600 hover:text-indigo-800 font-medium"
              >
                오늘
              </button>
            </div>
          )}
          
          <div className="flex-1 flex items-center bg-white dark:bg-neutral-900 border border-gray-300 rounded-lg px-3 py-1.5 shadow-sm">
            <Search className="w-4 h-4 text-gray-400 mr-2" />
            <input
              type="text"
              placeholder={searchMode === 'daily' ? "이 날짜의 대화 내용 검색..." : "전체 대화 내용 검색..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 text-sm text-gray-700 dark:text-gray-300 focus:outline-none bg-transparent"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="text-gray-400 hover:text-gray-600 dark:text-gray-400">
                <RefreshCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <div 
        ref={chatContainerRef}
        className="flex-1 overflow-y-auto p-4 bg-[#f8f9fa] space-y-4"
      >
        {filteredMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center flex-col text-gray-400">
            <Search className="w-10 h-10 mb-3 opacity-20" />
            <p className="text-sm">
              {searchQuery ? "검색 결과가 없습니다." : (searchMode === 'daily' ? "이 날짜에는 대화 내역이 없습니다." : "대화 내역이 없습니다.")}
            </p>
          </div>
        ) : (
          filteredMessages.map((msg, index) => {
            const isMe = msg.sender_uid === currentUser?.uid;
            const unreadCount = Math.max(0, totalAdmins - (msg.read_by?.length || 0));
            
            // 날짜 구분선 로직 (간단 구현)
            const prevMsg = index > 0 ? filteredMessages[index - 1] : null;
            let showDateDivider = false;
            if (searchMode === 'global') {
               const currDateStr = msg.created_at ? formatTime(msg.created_at, true).split(' ')[0] : '';
               const prevDateStr = prevMsg?.created_at ? formatTime(prevMsg.created_at, true).split(' ')[0] : '';
               if (currDateStr !== prevDateStr) showDateDivider = true;
            }
            
            return (
              <div key={msg.id}>
                {showDateDivider && (
                   <div className="flex justify-center my-4">
                     <span className="bg-gray-200 text-gray-500 dark:text-gray-400 text-xs px-3 py-1 rounded-full">
                       {msg.created_at ? formatTime(msg.created_at, true).split(' ')[0] : ''}
                     </span>
                   </div>
                )}
                
                <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} mb-4`}>
                  {!isMe && (
                    <span className="text-xs text-gray-500 dark:text-gray-400 mb-1 ml-1">{msg.sender_name}</span>
                  )}
                  
                  <div className={`flex items-end ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                    
                    {/* 말풍선 */}
                    <div className={`max-w-[70%] rounded-2xl px-4 py-2 text-sm shadow-sm ${
                      isMe 
                        ? 'bg-indigo-600 text-white rounded-br-none' 
                        : 'bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 text-gray-800 dark:text-gray-100 rounded-bl-none'
                    }`}>
                      {/* 검색어 하이라이트 (매우 간단한 버전) */}
                      {searchQuery && msg.text.toLowerCase().includes(searchQuery.toLowerCase()) 
                        ? <span className="bg-yellow-200 text-gray-900 dark:text-white rounded px-0.5">{msg.text}</span>
                        : msg.text}
                    </div>
                    
                    {/* 시간 및 안 읽은 사람 수 */}
                    <div className={`flex flex-col text-[11px] mx-2 mb-1 ${isMe ? 'items-end' : 'items-start'}`}>
                      {unreadCount > 0 && (
                        <span className="text-yellow-500 font-bold mb-0.5">{unreadCount}</span>
                      )}
                      <span className="text-gray-400 whitespace-nowrap">
                        {formatTime(msg.created_at, searchMode === 'global')}
                      </span>
                    </div>
                    
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-white dark:bg-neutral-900 border-t border-gray-200 dark:border-neutral-700 flex-shrink-0">
        <form onSubmit={handleSendMessage} className="flex items-center gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="메시지를 입력하세요..."
            className="flex-1 bg-gray-50 dark:bg-neutral-800 border border-gray-300 rounded-full px-5 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="w-12 h-12 bg-indigo-600 rounded-full flex items-center justify-center text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex-shrink-0 shadow-md"
          >
            <Send className="w-5 h-5 ml-1" />
          </button>
        </form>
      </div>

    </div>
  );
}
