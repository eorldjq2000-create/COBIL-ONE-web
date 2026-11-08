export interface Client {
  id: string
  client_name: string
  contact?: string
  email?: string
  company_code: string
  warehouse_ids?: string[]
  _optimistic?: boolean
  po_blocked?: boolean
  po_block_reason?: string | null
}

export interface WarehouseOption {
  id: string
  name: string
  branch_id?: string
}
