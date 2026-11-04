export type FolderAccessMode = 'ALL' | 'MANAGERS' | 'LIST';

export interface FolderAccess {
  mode: FolderAccessMode;
  departments?: string[];
  uids?: string[];
}

export interface DocUser {
  uid: string;
  role?: string;
  permission_level?: number;
  department?: string;
  departments?: string[];
  department_id?: string;
  is_approved?: boolean;
}

export interface DocFolder {
  id: string;
  name: string;
  parent_id: string | null;
  depth: 1 | 2 | 3;
  access: FolderAccess;
  managers: string[];
  created_by?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export type DocumentKind = 'FILE' | 'LINK_APPROVAL' | 'LINK_TRADE';
export type DocumentStatus = 'ACTIVE' | 'ARCHIVED' | 'DELETED';
export type TextExtractStatus = 'NONE' | 'PENDING' | 'DONE' | 'FAILED';
export type VersionState = 'PENDING' | 'READY';

export interface DocLinkRef {
  type: 'APPROVAL' | 'TRADE';
  id: string;
}

export interface DocVersion {
  version: number;
  r2_key: string;
  mime: string;
  size_bytes: number;
  sha256?: string;
  uploaded_by: string;
  uploaded_at: string | null;
  note?: string;
  state: VersionState;
}

export interface DocumentItem {
  id: string;
  folder_id: string;
  title: string;
  description: string;
  tags: string[];
  search_tokens: string[];
  kind: DocumentKind;
  source_ref: DocLinkRef | null;
  current_version: number;
  mime: string;
  size_bytes: number;
  ext: string;
  status: DocumentStatus;
  legal_hold: boolean;
  retention_until: string | null;
  ai_indexable: boolean;
  text_status: TextExtractStatus;
  created_by: string;
  created_at: string | null;
  updated_at: string | null;
  deleted_at?: string | null;
}

export interface DocUsageSummary {
  bytes_total: number;
  doc_count: number;
  max_bytes: number;
}
