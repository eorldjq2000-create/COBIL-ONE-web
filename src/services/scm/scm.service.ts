import type { ScmActionContext } from "./scm-actions/types";
import { handleQuarantineStaleTrx, handleCreateEstimate, handleAcceptEstimate, handleDeleteEstimate } from "./scm-actions/estimates";
import { handleInboundCheck, handleCreateShipment, handleConfirmShipment } from "./scm-actions/shipments";
import { handleCreateWorkorder, handleBypassRoute } from "./scm-actions/workorders";
import { handleVisionFeedback, handleProcessReturn, handleClaimQuality, handleResolveQualityClaim } from "./scm-actions/quality";
import { handleAuditInventory, handleCfoResolveAudit } from "./scm-actions/inventory-audits";
import { handleClosePo, handleMarkPoPaid } from "./scm-actions/purchaseOrderActions";

const handlers: Record<string, (context: ScmActionContext) => Promise<any>> = {
  "QUARANTINE_STALE_TRX": handleQuarantineStaleTrx,
  "CREATE_ESTIMATE": handleCreateEstimate,
  "ACCEPT_ESTIMATE": handleAcceptEstimate,
  "DELETE_ESTIMATE": handleDeleteEstimate,
  "INBOUND_CHECK": handleInboundCheck,
  "CREATE_SHIPMENT": handleCreateShipment,
  "CONFIRM_SHIPMENT": handleConfirmShipment,
  "CREATE_WORKORDER": handleCreateWorkorder,
  "BYPASS_ROUTE": handleBypassRoute,
  "VISION_FEEDBACK": handleVisionFeedback,
  "PROCESS_RETURN": handleProcessReturn,
  "CLAIM_QUALITY": handleClaimQuality,
  "RESOLVE_QUALITY_CLAIM": handleResolveQualityClaim,
  "AUDIT_INVENTORY": handleAuditInventory,
  "CFO_RESOLVE_AUDIT": handleCfoResolveAudit,
  "CLOSE_PO": handleClosePo,
  "MARK_PO_PAID": handleMarkPoPaid,
};

export async function handleScmAction(action: string, payload: any, companyRef: any, adminDb: any, uid: string, company_code: string, role?: string) {
  const handler = handlers[action];
  if (!handler) return null;
  return handler({ payload, companyRef, adminDb, uid, company_code, role });
}
