// 결재 문서 참여자 평탄 목록 — approvalDocVisibility.canSeeApproval 이 참여자로 보는 집합과 같아야 한다.
// 지점 격리 규칙이 켜진 회사에서 다른 지점 결재자가 자기 결재 문서를 볼 수 있게 하는 예외의 근거.

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

export function computeParticipantUids(doc: Record<string, any> | null | undefined): string[] {
  if (!doc) return [];
  const out = new Set<string>();
  const add = (v: unknown) => {
    const s = str(v);
    if (s) out.add(s);
  };
  add(doc.requester_uid);
  add(doc.drafter_uid);
  add(doc.uid);
  add(doc.approver_uid);
  if (Array.isArray(doc.approval_line)) {
    for (const step of doc.approval_line) {
      if (!step || typeof step !== 'object') continue;
      add(step.uid);
      add(step.approverUid);
      if (Array.isArray(step.approvers)) {
        for (const a of step.approvers) {
          if (a && typeof a === 'object') {
            add(a.uid);
            add(a.approverUid);
          }
        }
      }
    }
  }
  if (Array.isArray(doc.cc_uids)) doc.cc_uids.forEach(add);
  return Array.from(out).sort();
}

// 처리 단계마다 참여자는 늘기만 한다(이미 본 사람이 목록에서 빠지면 문서를 못 보게 됨)
export function mergeParticipantUids(existing: unknown, doc: Record<string, any>): string[] {
  const prev = Array.isArray(existing) ? existing.filter((v): v is string => typeof v === 'string' && !!v.trim()) : [];
  return Array.from(new Set([...prev, ...computeParticipantUids(doc)])).sort();
}
