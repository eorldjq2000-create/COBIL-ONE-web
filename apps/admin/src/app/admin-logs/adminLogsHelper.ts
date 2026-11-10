export function getActionBadge(actionType: string): string {
  if (!actionType) return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400';
  if (actionType.includes('BAN') || actionType.includes('DELETE') || actionType.includes('DEMOTE')) {
    return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400';
  }
  if (actionType.includes('CREATE') || actionType.includes('PROMOTE') || actionType.includes('ASSIGN')) {
    return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400';
  }
  if (actionType.includes('ADJUST') || actionType.includes('UPDATE')) {
    return 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400';
  }
  return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400';
}

export function filterAdminLogs(
  logs: any[],
  startDate: string,
  endDate: string,
  searchTerm: string
): any[] {
  return logs.filter(log => {
    let isWithinDate = true;
    if (startDate || endDate) {
      const logTime = log.created_at?.seconds ? log.created_at.seconds * 1000 : new Date(log.created_at).getTime();
      const start = startDate ? new Date(startDate).setHours(0, 0, 0, 0) : -Infinity;
      const end = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;
      if (logTime < start || logTime > end) {
        isWithinDate = false;
      }
    }

    if (!isWithinDate) return false;

    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const searchTargets = [
      log.operator_name,
      log.admin_email,
      log.action,
      log.action_type,
      log.details,
      log.operator_id,
      log.admin_uid,
      log.target_id,
    ];
    return searchTargets.some(field => field?.toLowerCase().includes(term));
  });
}
