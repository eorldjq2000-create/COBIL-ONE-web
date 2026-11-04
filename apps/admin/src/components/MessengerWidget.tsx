"use client"

import { useEffect, useState, useRef } from "react"
import { collection, query, onSnapshot, where, addDoc, serverTimestamp, getDocs, doc, updateDoc, arrayUnion } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { MessageCircle, X, ArrowLeft } from "lucide-react"
import FAQChatbot from "./FAQChatbot"
import { Message, ChatUser } from "./messengerTypes"
import { MessengerUserList } from "./MessengerUserList"
import { MessengerChatView } from "./MessengerChatView"

export default function MessengerWidget() {
  const { appUser } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [view, setView] = useState<'list' | 'chat'>('list')
  const [users, setUsers] = useState<ChatUser[]>([])
  const [selectedChat, setSelectedChat] = useState<ChatUser | 'global' | 'faq' | null>(null)
  
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState("")
  const [chatSearchQuery, setChatSearchQuery] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen || !appUser?.company_code) return
    const fetchUsers = async () => {
      try {
        const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
        const snapshot = await getDocs(q)
        const data = snapshot.docs.map(docSnap => docSnap.data() as ChatUser)
        setUsers(data.filter(u => u.uid !== appUser.uid))
      } catch (e) {
        console.error(e)
      }
    }
    fetchUsers()
  }, [isOpen, appUser?.company_code, appUser?.uid])

  useEffect(() => {
    if (view !== 'chat' || !selectedChat || !db || !appUser?.company_code) return
    const company_code = appUser.company_code
    
    let chatId = "global"
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser.uid, selectedChat.uid].sort().join('_')
    }

    try {
      const q = query(collection(db, "Companies", company_code, "Messenger"))
      const unsubscribe = onSnapshot(q, (snapshot) => {
        let data = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })) as Message[]
        
        data = data.filter(msg => {
          if (chatId === "global") {
            return !msg.chatId || msg.chatId === "global"
          } else {
            return msg.chatId === chatId
          }
        })
        
        const unreadDocs = snapshot.docs.filter(docSnap => {
          const d = docSnap.data();
          const isCurrentChat = (chatId === "global" && (!d.chatId || d.chatId === "global")) || (chatId !== "global" && d.chatId === chatId);
          return isCurrentChat && (!d.readBy || !d.readBy.includes(appUser.uid));
        });

        unreadDocs.forEach(docSnap => {
          updateDoc(doc(db, "Companies", company_code, "Messenger", docSnap.id), {
            readBy: arrayUnion(appUser.uid)
          }).catch(console.error);
        });
        
        data.sort((a, b) => {
          const timeA = a.created_at?.toMillis() || 0
          const timeB = b.created_at?.toMillis() || 0
          return timeA - timeB
        })

        setMessages(data)
        setTimeout(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight
          }
        }, 100)
      }, (err) => {
        console.error("Messenger error:", err)
      })
      return () => unsubscribe()
    } catch(e) {
      console.error(e)
    }
  }, [view, selectedChat, appUser?.company_code, appUser?.uid])

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    const company_code = appUser?.company_code
    if (!text.trim() || !selectedChat || !company_code) return
    const content = text
    setText("")
    
    let chatId = "global"
    let receiver_uid = null
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser?.uid || '', selectedChat.uid].sort().join('_')
      receiver_uid = selectedChat.uid
    }

    try {
      await addDoc(collection(db, "Companies", company_code, "Messenger"), {
        company_code: company_code,
        sender_uid: appUser?.uid,
        sender_name: appUser?.user_name,
        receiver_uid: receiver_uid,
        chatId: chatId,
        content: content.trim(),
        created_at: serverTimestamp(),
        readBy: [appUser?.uid]
      })
    } catch (e) {
      console.error(e)
    }
  }

  if (!appUser?.company_code) return null

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className={`fixed bottom-6 right-6 p-4 bg-blue-600 text-white rounded-full shadow-2xl hover:bg-blue-700 transition-all z-50 ${isOpen ? 'scale-0 opacity-0 pointer-events-none' : 'scale-100 opacity-100'}`}
      >
        <MessageCircle className="w-6 h-6" />
      </button>

      {isOpen && (
        <div className="fixed bottom-6 right-6 w-80 md:w-96 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl flex flex-col z-50 overflow-hidden animate-in zoom-in-95" style={{ height: '500px', maxHeight: '80vh' }}>
          <div className="bg-blue-600 text-white p-4 flex justify-between items-center shrink-0">
            <div className="font-bold flex items-center gap-2">
              {view === 'chat' ? (
                <button onClick={() => setView('list')} className="hover:bg-blue-700 p-1 -ml-1 rounded-full transition-colors"><ArrowLeft className="w-5 h-5" /></button>
              ) : (
                <MessageCircle className="w-5 h-5" />
              )}
              {view === 'list' ? '사내 메신저' : (selectedChat === 'global' ? '사내 메신저 (전체)' : selectedChat === 'faq' ? '고객센터 FAQ 챗봇' : `${selectedChat?.user_name} 님`)}
            </div>
            <button onClick={() => { setIsOpen(false); setView('list'); setChatSearchQuery(''); }} className="hover:bg-blue-700 p-1 rounded-full transition-colors"><X className="w-5 h-5" /></button>
          </div>
          
          {view === 'list' && (
            <MessengerUserList
              users={users}
              onSelectChat={(c) => { setSelectedChat(c); setView('chat'); }}
            />
          )}

          {view === 'chat' && (
            selectedChat === 'faq' ? (
              <FAQChatbot />
            ) : (
              <MessengerChatView
                chatSearchQuery={chatSearchQuery}
                setChatSearchQuery={setChatSearchQuery}
                messages={messages}
                scrollRef={scrollRef}
                appUser={appUser}
                users={users}
                selectedChat={selectedChat}
                text={text}
                setText={setText}
                onSend={handleSend}
              />
            )
          )}
        </div>
      )}
    </>
  )
}
