'use client';

import type { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { cardClaimSchema, cardTransactionSchema, corporateCardSchema,
  formatExpenseKrw, sumExpenseKrw } from './expenseV2.schemas';

interface Props {
  cards: z.infer<typeof corporateCardSchema>[];
  transactions: z.infer<typeof cardTransactionSchema>[];
  cardClaims: z.infer<typeof cardClaimSchema>[];
}

export default function ExpenseCardRecords({ cards, transactions, cardClaims }: Props) {
  const { t } = useLanguage();
  const transactionIds = new Set(transactions.map(transaction => transaction.id));
  const claims = cardClaims.filter(claim => transactionIds.has(claim.card_transaction_id));
  return <section className="border rounded-2xl p-5 space-y-4 overflow-x-auto">
    <h3 className="font-bold">{t('법인카드 사용 내역')}</h3>
    <p>{t('등록 법인카드')}: {cards.length}</p>
    <ul>{cards.map(card => <li key={card.id}>{t(card.status)}</li>)}</ul>
    <p>{t('조회 월 카드 청구 금액')}: {formatExpenseKrw(sumExpenseKrw(claims.map(claim => claim.claimed_amount_krw)))} {t('원')}</p>
    <table className="w-full text-left text-sm">
      <thead><tr><th scope="col">{t('승인 일시')}</th><th scope="col">{t('가맹점')}</th>
        <th scope="col">{t('금액')}</th><th scope="col">{t('상태')}</th></tr></thead>
      <tbody>{transactions.map(transaction => <tr key={transaction.id}>
        <td className="py-3">{new Date(transaction.approved_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</td>
        <td>{transaction.merchant_name ?? t('가맹점 미제공')}</td>
        <td>{formatExpenseKrw(transaction.amount_krw)} {t('원')}</td><td>{t(transaction.status)}</td>
      </tr>)}</tbody>
    </table>
    {transactions.length === 0 && <p>{t('조회 월의 카드 사용 내역이 없습니다.')}</p>}
  </section>;
}
