-- ============================================================================
-- Migration: 0032_perf_indexes.sql
-- Intent: PGR12-PERF1 — 외래키 인덱스 누락 32개 해소 및 대표 목록 조회 5개 최적화
-- 주의: 운영 배포 시 대량 데이터 테이블의 락(Lock)을 방지하려면 트랜잭션 외부에서 CONCURRENTLY 옵션을 적용해야 합니다.
--       (예: CREATE INDEX CONCURRENTLY IF NOT EXISTS ...)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. 외래키(Foreign Key) 누락 인덱스 32개
-- ----------------------------------------------------------------------------

-- app.bank_reconciliation
CREATE INDEX IF NOT EXISTS idx_bank_reconciliation_reversed_by ON app.bank_reconciliation ("reversed_by");
CREATE INDEX IF NOT EXISTS idx_bank_reconciliation_company_id_open_item_id ON app.bank_reconciliation ("company_id", "open_item_id");

-- app.branch
CREATE INDEX IF NOT EXISTS idx_branch_company_id_tax_unit_id ON app.branch ("company_id", "tax_unit_id");

-- app.branch_transfer
CREATE INDEX IF NOT EXISTS idx_branch_transfer_company_id_from_branch_id ON app.branch_transfer ("company_id", "from_branch_id");
CREATE INDEX IF NOT EXISTS idx_branch_transfer_company_id_to_branch_id ON app.branch_transfer ("company_id", "to_branch_id");

-- app.budget_snapshot
CREATE INDEX IF NOT EXISTS idx_budget_snapshot_company_id_expense_claim_id ON app.budget_snapshot ("company_id", "expense_claim_id");

-- app.card_transaction
CREATE INDEX IF NOT EXISTS idx_card_transaction_company_id_account_id ON app.card_transaction ("company_id", "account_id");
CREATE INDEX IF NOT EXISTS idx_card_transaction_company_id_dimension_id ON app.card_transaction ("company_id", "dimension_id");

-- app.cost_component
CREATE INDEX IF NOT EXISTS idx_cost_component_company_id_production_order_id ON app.cost_component ("company_id", "production_order_id");

-- app.download_log
CREATE INDEX IF NOT EXISTS idx_download_log_company_id ON app.download_log ("company_id");

-- app.expense_line
CREATE INDEX IF NOT EXISTS idx_expense_line_company_id_dimension_id ON app.expense_line ("company_id", "dimension_id");

-- app.goods_receipt_line
CREATE INDEX IF NOT EXISTS idx_goods_receipt_line_company_id_goods_receipt_id ON app.goods_receipt_line ("company_id", "goods_receipt_id");

-- app.inventory_valuation_layer
CREATE INDEX IF NOT EXISTS idx_inventory_valuation_layer_company_id_valuation_run_id ON app.inventory_valuation_layer ("company_id", "valuation_run_id");

-- app.inventory_valuation_run
CREATE INDEX IF NOT EXISTS idx_inventory_valuation_run_company_id_tax_unit_id ON app.inventory_valuation_run ("company_id", "tax_unit_id");

-- app.journal_line
CREATE INDEX IF NOT EXISTS idx_journal_line_company_id_bank_account_id ON app.journal_line ("company_id", "bank_account_id");

-- app.member_invite
CREATE INDEX IF NOT EXISTS idx_member_invite_company_id_accepted_member_id ON app.member_invite ("company_id", "accepted_member_id");
CREATE INDEX IF NOT EXISTS idx_member_invite_company_id_invited_by ON app.member_invite ("company_id", "invited_by");
CREATE INDEX IF NOT EXISTS idx_member_invite_company_id_org_unit_id ON app.member_invite ("company_id", "org_unit_id");

-- app.mrp_run
CREATE INDEX IF NOT EXISTS idx_mrp_run_company_id_previous_run_id ON app.mrp_run ("company_id", "previous_run_id");

-- app.open_item
CREATE INDEX IF NOT EXISTS idx_open_item_company_id_account_id ON app.open_item ("company_id", "account_id");
CREATE INDEX IF NOT EXISTS idx_open_item_company_id_party_id ON app.open_item ("company_id", "party_id");

-- app.production_order
CREATE INDEX IF NOT EXISTS idx_production_order_company_id_mrp_requirement_id ON app.production_order ("company_id", "mrp_requirement_id");

-- app.restore_drill
CREATE INDEX IF NOT EXISTS idx_restore_drill_company_id_backup_run_id ON app.restore_drill ("company_id", "backup_run_id");

-- app.routing
CREATE INDEX IF NOT EXISTS idx_routing_company_id_item_id ON app.routing ("company_id", "item_id");

-- app.sales_order
CREATE INDEX IF NOT EXISTS idx_sales_order_company_id_party_id ON app.sales_order ("company_id", "party_id");

-- app.sales_order_line
CREATE INDEX IF NOT EXISTS idx_sales_order_line_company_id_item_id ON app.sales_order_line ("company_id", "item_id");

-- app.sample_request
CREATE INDEX IF NOT EXISTS idx_sample_request_company_id_item_id ON app.sample_request ("company_id", "item_id");
CREATE INDEX IF NOT EXISTS idx_sample_request_company_id_party_id ON app.sample_request ("company_id", "party_id");

-- app.shift_assignment
CREATE INDEX IF NOT EXISTS idx_shift_assignment_company_id_shift_pattern_id ON app.shift_assignment ("company_id", "shift_pattern_id");

-- app.stock_movement
CREATE INDEX IF NOT EXISTS idx_stock_movement_lot_id ON app.stock_movement ("lot_id");

-- app.stock_movement_allocation
CREATE INDEX IF NOT EXISTS idx_stock_movement_allocation_company_id_stock_movement_id ON app.stock_movement_allocation ("company_id", "stock_movement_id");

-- app.tax_transmission_attempt
CREATE INDEX IF NOT EXISTS idx_tax_transmission_attempt_outbox_event_id ON app.tax_transmission_attempt ("outbox_event_id");


-- ----------------------------------------------------------------------------
-- 2. 대표 목록 조회 5개 최적화 복합 인덱스 (company_id, created_at DESC, id DESC)
-- ----------------------------------------------------------------------------

-- 1) 전표 목록 (journal-entries -> app.journal_entry)
CREATE INDEX IF NOT EXISTS idx_journal_entry_company_created_id ON app.journal_entry ("company_id", "created_at" DESC, "id" DESC);

-- 2) 재고 수불 (stock-movements -> app.stock_movement)
CREATE INDEX IF NOT EXISTS idx_stock_movement_company_created_id ON app.stock_movement ("company_id", "created_at" DESC, "id" DESC);

-- 3) 판매주문 (sales-orders -> app.sales_order)
CREATE INDEX IF NOT EXISTS idx_sales_order_company_created_id ON app.sales_order ("company_id", "created_at" DESC, "id" DESC);

-- 4) 구매주문 (purchase-orders -> app.purchase_order)
CREATE INDEX IF NOT EXISTS idx_purchase_order_company_created_id ON app.purchase_order ("company_id", "created_at" DESC, "id" DESC);

-- 5) 근태 목록 (attendance-days -> app.attendance_day)
CREATE INDEX IF NOT EXISTS idx_attendance_day_company_created_id ON app.attendance_day ("company_id", "created_at" DESC, "id" DESC);
