import { z } from 'zod';

export interface ReturnMaterialItem {
  name: string;
  qty: number;
  returned_at?: string;
  returned_by?: string;
}

export interface RawMaterial {
  name?: string;
  raw_material_name?: string;
  item_name?: string;
  required_qty?: number;
  required_quantity?: number;
  qty?: number;
  sku_code?: string;
  raw_material_id?: string;
}

export interface ReturnInvDoc {
  id: string;
  ref: FirebaseFirestore.DocumentReference;
  item_name?: string;
  sku_code?: string;
  quantity?: number;
  raw: Record<string, unknown>;
}

export const ReturnItemSchema = z.object({
  name: z.string().min(1, '자재명이 누락되었습니다.'),
  qty: z.number().positive('반납 수량은 0보다 커야 합니다.'),
});

export const ReturnBodySchema = z.object({
  orderId: z.string().min(1, '지시서 ID가 누락되었습니다.'),
  items: z.array(ReturnItemSchema).min(1, '반납할 자재 항목이 필요합니다.'),
});
