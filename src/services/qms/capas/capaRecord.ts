// CAPA 신규 등록 문서 본문 조립 (route.ts 에서 분리, 필드·기본값 그대로)
import { docBranchUid } from '@/lib/branch/docBranch';

type Actor = Parameters<typeof docBranchUid>[0]['actor'];

export function buildCapaRecord(
  body: Record<string, any>,
  capaDocNo: string,
  uid: string,
  user_name: string | undefined,
  actor: Actor,
) {
  const {
    title,
    ncr_id,
    source = 'NCR_ESCALATION',
    item_code,
    item_name,
    d1_team,
    d2_problem,
    d3_containment,
    d4_root_cause_5why,
    d5_corrective_action,
    d6_implementation_plan,
    d7_prevent_recurrence,
  } = body;

  return {
    capa_number: capaDocNo,
    title: title.trim(),
    ncr_id: ncr_id || null,
    source,
    item_code: item_code || '',
    item_name: item_name || '',
    stage: 'ISSUED',
    effectiveness_verified: false,
    d1_team: d1_team || [],
    d2_problem: d2_problem || '',
    d3_containment: d3_containment || '',
    d4_root_cause_5why: d4_root_cause_5why || [],
    d5_corrective_action: d5_corrective_action || '',
    d6_implementation_plan: d6_implementation_plan || '',
    d7_prevent_recurrence: d7_prevent_recurrence || '',
    created_by: uid,
    created_by_name: user_name || '담당자',
    created_at: new Date().toISOString(),
    branch_uid: docBranchUid({ actor }),
  };
}
