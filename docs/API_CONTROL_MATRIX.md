# API Control Matrix

**Generated:** 2026-08-14 16:26:10 +09:00
**Scope:** 155 API routes discovered under `src/app/api`.

> This inventory is generated from static code markers. Entries marked for manual review must be validated for authorization, ownership, signature validation, and tenant isolation before a security sign-off.

## Risk summary

| Risk | Route count |
|---|---:|
| High | 47 |
| Medium | 20 |
| Standard | 88 |

## Route control inventory

| Route | Methods | Authentication marker | Tenant-scope marker | Risk | Observability marker |
|---|---|---|---|---|---|
| /api/ai/advanced | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/ai/feedback | POST | Manual review required | User scope marker / manual review | Standard | Console error marker only |
| /api/ai/rag-query | POST | Manual review required | Manual review required | Standard | Console error marker only |
| /api/ai/scrape | POST | Manual review required | Manual review required | Standard | Manual review required |
| /api/analytics/abc | GET | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/analytics/bi | POST | Manual review required | Company tenant marker | Standard | Console error marker only |
| /api/apply | POST | Manual review required | Company tenant marker | Standard | Console error marker only |
| /api/apply/upload-url | POST | Manual review required | Company tenant marker | Standard | Console error marker only |
| /api/approval/approve | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/approval/forms | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/assets | GET | Manual review required | Manual review required | Standard | Console error marker only |
| /api/assets/upload-url | POST | Manual review required | Manual review required | Medium | Console error marker only |
| /api/audit/worm | POST | verifyUser | Company tenant marker | Standard | Structured log/audit marker |
| /api/auth/leave-company | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/auth/logout | POST | Token/session validation | User scope marker / manual review | High | Console error marker only |
| /api/auth/register-master | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/auth/register-staff | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/auth/session | POST, DELETE | Manual review required | Manual review required | High | Console error marker only |
| /api/auth/set-token-cookie | POST | Manual review required | Manual review required | High | Console error marker only |
| /api/auth/withdraw | POST | Manual review required | User scope marker / manual review | High | Structured log/audit marker |
| /api/billing/charge | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/collaboration/calendar | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/collaboration/messenger/read | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/collaboration/messenger/send | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/collaboration | POST | Token/session validation | Company tenant marker | Standard | Structured log/audit marker |
| /api/collaboration/tasks | POST, PATCH | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/companies/approve-staff | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/companies/branches | GET, POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/companies/branches-collection | GET | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/companies/create-personal | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/companies/delete | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/companies/join | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/companies/staff-update | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/crm/ocr/business-card | POST | Token/session validation | Company tenant marker | Medium | Console error marker only |
| /api/cron/daily-briefing | GET | Verify cron secret manually | Manual review required | Standard | Console error marker only |
| /api/cron/finance-snapshot | GET | Verify cron secret manually | Manual review required | Standard | Console error marker only |
| /api/cron/hourly-dispatcher | GET | Verify cron secret manually | Manual review required | Standard | Structured log/audit marker |
| /api/cron/hr-snapshot | GET | Verify cron secret manually | Manual review required | Standard | Console error marker only |
| /api/cron/inventory-snapshot | POST | Verify cron secret manually | Company tenant marker | Standard | Manual review required |
| /api/cron/minutely-dispatcher | GET | Verify cron secret manually | Manual review required | Standard | Console error marker only |
| /api/cron/outbox-relay | GET | Verify cron secret manually | Company tenant marker | Standard | Console error marker only |
| /api/cron/production-snapshot | GET | Verify cron secret manually | Company tenant marker | Standard | Console error marker only |
| /api/cron/purge-expired-sar | GET | Verify cron secret manually | Manual review required | Standard | Console error marker only |
| /api/cron/sales-snapshot | GET | Verify cron secret manually | Company tenant marker | Standard | Console error marker only |
| /api/cron/sweep-audit-logs | GET | Verify cron secret manually | Company tenant marker | Standard | Structured log/audit marker |
| /api/cron/sweep-ocr-jobs | GET | Verify cron secret manually | Company tenant marker | Standard | Console error marker only |
| /api/dashboard/events | DELETE | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/dashboard/stats | GET | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/external-apis/address | GET | Manual review required | Manual review required | Standard | Manual review required |
| /api/external-apis/business-check | POST | Manual review required | Manual review required | Standard | Manual review required |
| /api/external-apis/customs | GET | Manual review required | Manual review required | Standard | Manual review required |
| /api/external-apis/exchange-rate | GET | Manual review required | Manual review required | Standard | Manual review required |
| /api/external-apis/holidays | GET | Manual review required | Manual review required | Standard | Console error marker only |
| /api/external-apis/nts | POST | Manual review required | Manual review required | Standard | Console error marker only |
| /api/external-apis/ocr | POST | Manual review required | Company tenant marker | Standard | Structured log/audit marker |
| /api/external-apis/tracking | GET | Manual review required | Company tenant marker | Standard | Manual review required |
| /api/external-apis/translate | POST | Manual review required | Manual review required | Standard | Manual review required |
| /api/external-apis/weather | GET | Manual review required | Manual review required | Standard | Manual review required |
| /api/finance/aging/journal | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/aging | GET | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/budget/check | POST | Manual review required | Company tenant marker | High | Structured log/audit marker |
| /api/finance/budget | GET, POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/cards/manual | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/finance/expenses | POST, DELETE | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/fallback | POST | verifyUser | Company tenant marker | High | Structured log/audit marker |
| /api/finance/initial-data | GET | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/journal/batch | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/journal/extend | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/journal/ocr | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/finance/journal/ocr-submit | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/journal/receipt-proxy | GET | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/finance/journal/status | POST | Manual review required | Company tenant marker | High | Console error marker only |
| /api/finance/journal/update | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/finance/journal-entries | GET, POST | verifyUser | Company tenant marker | High | Structured log/audit marker |
| /api/finance/quick-expense | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/finance | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/finance/tax/ocr | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/finance/tax | POST | verifyUser | User scope marker / manual review | High | Console error marker only |
| /api/finance/vat | GET, POST | verifyUser | Company tenant marker | High | Manual review required |
| /api/finance/weather | GET | Manual review required | Manual review required | High | Console error marker only |
| /api/firebase-config | GET | Public by design | Manual review required | Standard | Manual review required |
| /api/hr/attendance | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr/departments | POST | verifyUser | Company tenant marker | Standard | Structured log/audit marker |
| /api/hr/leave | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr/mbo | GET, POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr/payroll | POST, PUT | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr/payroll-settings | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr/recruiting/download-sar | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/hr/recruiting | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/hr/set-claims | POST | Manual review required | User scope marker / manual review | Standard | Console error marker only |
| /api/hr/staff/effective-permissions | GET | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/hr/staff | POST | Token/session validation | Company tenant marker | Standard | Structured log/audit marker |
| /api/inventory/alarms | POST | Token/session validation | Company tenant marker | Medium | Console error marker only |
| /api/inventory/folders | POST, PUT, DELETE | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/inventory/items | POST, PUT, DELETE | Token/session validation | Company tenant marker | Medium | Manual review required |
| /api/inventory/orders | POST | Token/session validation | Company tenant marker | Medium | Console error marker only |
| /api/inventory/stock-adjust | POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/inventory/transactions | POST | Token/session validation | Company tenant marker | Medium | Console error marker only |
| /api/logistics/carriers | GET | verifyUser | Company tenant marker | Standard | Manual review required |
| /api/logistics/pipeline | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/logistics/shipments | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/mrp/explode | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/notifications/send | POST | Manual review required | User scope marker / manual review | Standard | Console error marker only |
| /api/payments/verify | POST | Manual review required | User scope marker / manual review | High | Console error marker only |
| /api/portone/cancel | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/portone/pay-with-credits | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/portone/prepare-token-purchase | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/portone/resume | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/portone/subscribe | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/portone/upgrade/calculate | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/portone/upgrade | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/portone/verify | POST | Manual review required | Company tenant marker | High | Console error marker only |
| /api/portone/webhook | POST | Verify webhook signature manually | Company tenant marker | High | Console error marker only |
| /api/production/bom | POST, PUT | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/production/complete | POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/production/flush-shots | POST | verifyUser | Company tenant marker | Medium | Manual review required |
| /api/production/mps | POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/production/mrp-calculate | POST | Manual review required | Company tenant marker | Medium | Console error marker only |
| /api/production/orders | PATCH, POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/production/qc-judgment | POST | verifyUser | Company tenant marker | Medium | Manual review required |
| /api/production/routing | POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/production/set-pin | POST | verifyUser | User scope marker / manual review | Medium | Console error marker only |
| /api/production/shifts-sync | POST | verifyUser | Company tenant marker | Medium | Manual review required |
| /api/proxy/[...path] | POST | Manual review required | Manual review required | Standard | Manual review required |
| /api/public/feature-flags | GET | Public by design | Manual review required | Standard | Console error marker only |
| /api/sales/delete | DELETE | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/sales/orders/approve | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/scm/clients/[id] | PUT, DELETE | verifyUser | Company tenant marker | High | Console error marker only |
| /api/scm/clients | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/scm/edi856/sftp | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/scm/purchase-orders/approve | POST | verifyUser | Company tenant marker | High | Console error marker only |
| /api/scm | POST | Token/session validation | Company tenant marker | Standard | Structured log/audit marker |
| /api/search | GET | Manual review required | Manual review required | Standard | Console error marker only |
| /api/settings/audit-logs/subscribe | POST | verifyUser | Company tenant marker | Standard | Structured log/audit marker |
| /api/settings/auto-report | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/settings/backups | POST, GET | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/settings/compliance | POST | Manual review required | Manual review required | Standard | Console error marker only |
| /api/settings/dashboard | POST | Token/session validation | User scope marker / manual review | Standard | Console error marker only |
| /api/settings/rank-permissions | GET, PUT | verifyUser | Company tenant marker | Standard | Structured log/audit marker |
| /api/settings/subscription/cancel-downgrade | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/summarize | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/sync/universal | POST | verifyUser | Company tenant marker | Standard | Structured log/audit marker |
| /api/system/dlq/resolve | POST | Token/session validation | Company tenant marker | High | Console error marker only |
| /api/system/error-logs | POST | Manual review required | Company tenant marker | High | Console error marker only |
| /api/test-db | GET | Manual review required | Manual review required | Standard | Manual review required |
| /api/trade/collections | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/trade/pipeline | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/trade/production-orders | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/trade/purchase-orders | POST | verifyUser | Company tenant marker | Standard | Console error marker only |
| /api/trade | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/trade/sales-orders | POST | Token/session validation | Company tenant marker | Standard | Console error marker only |
| /api/warehouse/barcode | POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/warehouse/branch-transfer | POST | verifyUser | Company tenant marker | Medium | Console error marker only |
| /api/workflow/stamp/register | POST | verifyUser | Company tenant marker | Standard | Manual review required |

## Required manual review for high-risk routes

| Control | Required evidence |
|---|---|
| Authentication | Non-public routes validate a trusted token or session. |
| Authorization | Role, company ownership, and resource ownership are verified. |
| Money and state transitions | Server recalculates money/state and prevents unsafe replay. |
| Auditability | Actor, company, target, result, and request identifier are recorded. |
| External input | Webhook signatures, uploads, and proxy targets are allowlisted and validated. |
