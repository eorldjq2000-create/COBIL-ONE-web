import { useLanguage } from '@/contexts/LanguageContext';

interface Props {
  items: { id: string; name: string | null; quantity: string }[];
}

export default function InspectItemList({ items }: Props) {
  const { t } = useLanguage();
  return <section className="space-y-3">
    <h3 className="font-bold">{t('발주 품목 목록')}</h3>
    <table className="w-full text-left text-sm">
      <thead><tr><th scope="col">{t('품목명')}</th><th scope="col">{t('발주 수량')}</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}>
        <td className="py-3">{item.name ?? t('품목 정보 확인 필요')}</td><td>{item.quantity}</td>
      </tr>)}</tbody>
    </table>
    {items.length === 0 && <p>{t('조회할 품목 내역이 없습니다.')}</p>}
  </section>;
}
