export interface Notice {
  id: string
  title: string
  content: string
  is_global: boolean
  author_name: string
  author_uid: string
  author_rank?: string
  created_at: any
  is_pinned?: boolean
}
