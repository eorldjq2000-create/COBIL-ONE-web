import { z } from 'zod';

export const OrderItemSchema = z.object({
  item_id: z.string().min(1, "Item ID is required").nullable(),
  item_name: z.string().min(1, "Item Name is required"),
  spec: z.string().max(200, "Spec must be at most 200 characters").optional(),
  quantity: z.number().int().positive("Quantity must be positive integer"),
  price: z.number().int("Price must be integer").optional(),
  total_price: z.number().int("Total price must be integer").optional(),
  price_key: z.string().max(40).optional(),
  expected_price: z.number().int().optional(),
  price_list_version: z.number().int().optional()
});

export const SalesOrderPayloadSchema = z.object({
  idempotency_key: z.string().uuid("Invalid idempotency key"),
  client_id: z.string().min(1, "Client ID is required"),
  client_name: z.string().min(1, "Client Name is required"),
  branch_id: z.string().min(1, "Branch ID is required"),
  delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Delivery date must be YYYY-MM-DD"),
  quotation_id: z.string().min(1, "Quotation ID is required").optional(),
  memo: z.string().max(1000, "Memo must be at most 1000 characters").optional(),
  supply_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Supply date must be YYYY-MM-DD").optional(),
  items: z.array(OrderItemSchema).min(1, "At least one item is required").max(200, "Maximum 200 items allowed")
});

export const PurchaseOrderItemSchema = z.object({
  item_id: z.string().min(1, "Item ID is required"),
  item_name: z.string().min(1, "Item Name is required"),
  spec: z.string().max(200, "Spec must be at most 200 characters").optional(),
  quantity: z.number().int().positive("Quantity must be positive integer"),
  price: z.number().int("Price must be integer").optional(),
  total_price: z.number().int("Total price must be integer").optional()
});

export const PurchaseOrderPayloadSchema = z.object({
  idempotency_key: z.string().uuid("Invalid idempotency key"),
  vendor_id: z.string().min(1, "Vendor ID is required"),
  vendor_name: z.string().min(1, "Vendor Name is required"),
  branch_id: z.string().min(1, "Branch ID is required"),
  expected_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected date must be YYYY-MM-DD"),
  items: z.array(PurchaseOrderItemSchema).min(1, "At least one item is required")
});

export const ProductionOrderPayloadSchema = z.object({
  idempotency_key: z.string().uuid("Invalid idempotency key"),
  product_id: z.string().min(1, "Product ID is required"),
  product_name: z.string().min(1, "Product Name is required"),
  branch_id: z.string().min(1, "Branch ID is required"),
  quantity: z.number().int().positive(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Due date must be YYYY-MM-DD"),
  bom_items: z.array(z.object({
    raw_material_id: z.string(),
    raw_material_name: z.string(),
    required_quantity: z.number().int().positive()
  })).optional()
});

export type SalesOrderPayload = z.infer<typeof SalesOrderPayloadSchema>;
export type PurchaseOrderPayload = z.infer<typeof PurchaseOrderPayloadSchema>;
export type ProductionOrderPayload = z.infer<typeof ProductionOrderPayloadSchema>;
