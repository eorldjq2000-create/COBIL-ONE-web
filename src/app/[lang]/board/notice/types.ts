export interface Notice {
  id: string; board_id: string; author_id: string; title: string; status: string; is_pinned: boolean;
  is_global: boolean; author_rank: string | null; published_at: string | null; created_at: string; row_version: number;
}
export interface NoticeDetail extends Notice { body: string }
export interface BoardRow { id: string; code: string; name: string; visibility: string; status: string; created_at: string }
