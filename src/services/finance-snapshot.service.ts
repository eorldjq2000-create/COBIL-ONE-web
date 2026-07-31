import { adminDb } from "@/lib/firebase-admin";

export async function createMonthlyFinanceSnapshots() {
  const d = new Date();
  const lastMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const targetMonthStr = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, "0")}`; // YYYY-MM
  const startDay = `${targetMonthStr}-01`;
  const endDay = `${targetMonthStr}-31`;

  const companiesSnap = await adminDb.collection("Companies").get();

  const promises = companiesSnap.docs.map(async (companyDoc) => {
    const cc = companyDoc.id;
    let totalRevenue = 0;
    let totalExpenses = 0;

    try {
      // 1. Get Expenses for last month
      const expensesQuery = adminDb
        .collection("Companies")
        .doc(cc)
        .collection("Expenses")
        .where("date", ">=", startDay)
        .where("date", "<=", endDay);
      const expensesSnap = await expensesQuery.get();
      
      expensesSnap.docs.forEach((doc) => {
        totalExpenses += Number(doc.data().amount || 0);
      });

      // 2. Get clientReceivables for last month
      const receivablesQuery = adminDb
        .collection("Companies")
        .doc(cc)
        .collection("clientReceivables")
        .where("dueDate", ">=", startDay)
        .where("dueDate", "<=", endDay);
      const receivablesSnap = await receivablesQuery.get();
      
      receivablesSnap.docs.forEach((doc) => {
        totalRevenue += Number(doc.data().amount || 0);
      });

      // 3. Calculate Margin & Net Income
      const netIncome = Math.floor(totalRevenue - totalExpenses);
      const margin = totalRevenue > 0 ? Number(((totalRevenue - totalExpenses) / totalRevenue * 100).toFixed(1)) : 0;

      // 4. Save Snapshot (Idempotent)
      await adminDb
        .collection("Companies")
        .doc(cc)
        .collection("finance_snapshots")
        .doc(targetMonthStr)
        .set(
          {
            month: targetMonthStr,
            revenue: totalRevenue,
            expenses: totalExpenses,
            net_income: netIncome,
            margin: margin,
            updated_at: new Date().toISOString(),
          },
          { merge: true }
        );
      
      console.log(`[Finance Snapshot] Created for ${cc} : ${targetMonthStr} (Rev: ${totalRevenue}, Exp: ${totalExpenses})`);
    } catch (err) {
      console.error(`[Finance Snapshot Error] Failed for company ${cc}:`, err);
    }
  });

  await Promise.all(promises);
}
