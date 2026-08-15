export interface Client {
  id: string
  client_name: string
  contact: string
  email: string
  company_code: string
  warehouse_ids?: string[]
  _optimistic?: boolean
}

export interface WarehouseOption {
  id: string
  name: string
  branch_id?: string
}
