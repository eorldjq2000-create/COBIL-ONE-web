import { HelpdeskFaq } from '@/lib/helpdesk/types';
import { DEFAULT_FAQS } from '@/lib/helpdesk/constants';

export async function getHelpdeskFaqs(
  db: any,
  company_code: string
): Promise<HelpdeskFaq[]> {
  const collectionRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('HelpdeskFaqs');

  const snapshot = await collectionRef.orderBy('order', 'asc').get();

  if (!snapshot.empty) {
    const list: HelpdeskFaq[] = [];
    snapshot.forEach((doc: any) => {
      list.push({ id: doc.id, ...doc.data() });
    });
    return list;
  }

  // 기본 FAQ 반환 (DB에 없더라도 사용자 즉시 조회 가능)
  return DEFAULT_FAQS.map((faq, index) => ({
    id: `faq_default_${index + 1}`,
    ...faq,
  }));
}
