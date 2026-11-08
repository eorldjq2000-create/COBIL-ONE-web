export interface FolderRow {
  id: string; parent_id: string | null; folder_name: string; folder_path: string; status: string; created_at: string;
}
export interface DocumentRow {
  id: string; folder_id: string; document_no: string; title: string; current_version: number;
  status: string; created_at: string; row_version: number;
}
export interface VersionRow {
  id: string; document_id: string; version_no: number; file_object_id: string; change_summary: string | null; created_at: string;
}
export type DocModal =
  | null | { type: 'NEW_FOLDER'; parentId: string | null } | { type: 'CREATE_DOC' }
  | { type: 'EDIT_DOC'; doc: DocumentRow } | { type: 'VERSION_HISTORY'; doc: DocumentRow };
