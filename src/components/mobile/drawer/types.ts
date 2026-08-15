export interface ChatUser {
  uid: string;
  user_name: string;
  rank?: string;
  role?: string;
}

export interface MessageItem {
  id: string;
  sender_name: string;
  content: string;
  // eslint-disable-next-line no-restricted-syntax -- Firestore timestamp
  created_at: any;
  sender_uid: string;
}
