export interface Branch {
  list_id: string
  list_name: string
}

export interface Product {
  item_id: string
  item_name: string
  sku_code: string
  price: number
  quantity: number
  list_id: string
}

export interface TransferLog {
  id: string
  from_list_id: string
  to_list_id: string
  barcode: string
  product_name: string
  amount: number
  status: string
  created_at: any
  created_by_name: string
}
