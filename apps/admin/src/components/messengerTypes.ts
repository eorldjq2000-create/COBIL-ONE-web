export interface Message {
  id: string;
  sender_uid: string;
  sender_name: string;
  content: string;
  created_at: any;
  chatId?: string;
  readBy?: string[];
}

export interface ChatUser {
  uid: string;
  user_name: string;
  rank?: string;
  role?: string;
}
