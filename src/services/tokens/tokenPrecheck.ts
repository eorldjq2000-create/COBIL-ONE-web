/**
 * 토큰 사전 검사 헬퍼 (트랜잭션 진입 전 잔액 확인용)
 * readTokenState와 동일한 기본값 규칙 준수:
 * - 이관된 회사: ACTIVE 상태 TokenLots remaining 합
 * - 레거시 회사: ai_token_balance ?? 10000
 */
export async function getBalanceForPrecheck(db: any, cc: string): Promise<number> {
  const companyRef = db.collection('Companies').doc(cc);
  const companySnap = await companyRef.get();
  if (!companySnap.exists) return 0;

  const companyData = companySnap.data() || {};
  if (companyData.token_lots_migrated_at) {
    const lotsSnap = await companyRef.collection('TokenLots').where('status', '==', 'ACTIVE').get();
    const docs = lotsSnap?.docs || [];
    return docs.reduce((acc: number, d: any) => acc + (d.data()?.remaining || 0), 0);
  }

  return typeof companyData.ai_token_balance === 'number' ? companyData.ai_token_balance : 10000;
}
