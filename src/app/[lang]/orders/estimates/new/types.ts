export interface Client {
  id: string;
  client_name: string;
}

export interface Item {
  id: string;
  item_name: string;
  price?: number;
  safety_stock?: number;
}

export interface SelectedItem {
  item_id: string;
  item_name: string;
  qty: number;
  estimated_price: number;
}
