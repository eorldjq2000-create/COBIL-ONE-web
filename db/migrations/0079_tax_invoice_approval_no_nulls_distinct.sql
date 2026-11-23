-- PGR181: DRAFT 세금계산서(approval_no IS NULL)가 회사당 1건만 허용되던 UNIQUE NULLS NOT DISTINCT 버그 수정
ALTER TABLE app.tax_invoice
  DROP CONSTRAINT IF EXISTS tax_invoice_company_id_approval_no_key;

ALTER TABLE app.tax_invoice
  ADD CONSTRAINT tax_invoice_company_id_approval_no_key UNIQUE (company_id, approval_no);
