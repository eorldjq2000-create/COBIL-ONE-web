import { WithholdingDiff, WithholdingRowDiff, WithholdingSummary } from './types';

export function calculateWithholdingDiff(
  liveSummary: WithholdingSummary,
  snapshotSummary: WithholdingSummary
): WithholdingDiff {
  const diff_people = liveSummary.total.people - snapshotSummary.total.people;
  const diff_total_paid = liveSummary.total.total_paid - snapshotSummary.total.total_paid;
  const diff_income_tax = liveSummary.total.income_tax - snapshotSummary.total.income_tax;
  const diff_local_tax = liveSummary.total.local_tax - snapshotSummary.total.local_tax;

  const row_diffs: WithholdingRowDiff[] = [];

  const snapRowMap = new Map(snapshotSummary.rows.map((r) => [r.code, r]));

  for (const liveRow of liveSummary.rows) {
    const snapRow = snapRowMap.get(liveRow.code) || {
      people: 0,
      total_paid: 0,
      income_tax: 0,
      local_tax: 0,
    };

    const rowDiffPeople = liveRow.people - snapRow.people;
    const rowDiffTotal = liveRow.total_paid - snapRow.total_paid;
    const rowDiffInc = liveRow.income_tax - snapRow.income_tax;
    const rowDiffLoc = liveRow.local_tax - snapRow.local_tax;

    if (rowDiffPeople !== 0 || rowDiffTotal !== 0 || rowDiffInc !== 0 || rowDiffLoc !== 0) {
      row_diffs.push({
        code: liveRow.code,
        name: liveRow.name,
        diff_people: rowDiffPeople,
        diff_total_paid: rowDiffTotal,
        diff_income_tax: rowDiffInc,
        diff_local_tax: rowDiffLoc,
      });
    }
  }

  const has_diff =
    diff_people !== 0 ||
    diff_total_paid !== 0 ||
    diff_income_tax !== 0 ||
    diff_local_tax !== 0;

  return {
    has_diff,
    diff_people,
    diff_total_paid,
    diff_income_tax,
    diff_local_tax,
    row_diffs,
  };
}
