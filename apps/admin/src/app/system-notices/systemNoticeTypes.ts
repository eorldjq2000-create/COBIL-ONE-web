export interface SystemNotice {
  id: string;
  title: string;
  content: string;
  is_active: boolean;
  is_urgent: boolean;
  created_at: any;
}

export interface SystemNoticeFormData {
  title: string;
  content: string;
  is_active: boolean;
  is_urgent: boolean;
}
