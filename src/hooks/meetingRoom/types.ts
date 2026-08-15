export interface Message {
  id: string;
  text: string;
  image_url?: string;
  sender_id: string;
  sender_name: string;
  created_at: any;
}

export interface Meeting {
  id: string;
  title: string;
  status: "ongoing" | "completed";
  created_at: any;
  date?: string;
  summary?: string;
}
