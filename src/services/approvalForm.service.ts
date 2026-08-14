import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export interface ApprovalFormPayload {
  title: string;
  doc_type: string;
  desc?: string;
  default_approval_line?: any[];
  fields?: any[];
  is_active?: boolean;
}

export const approvalFormService = {
  /**
   * 결재 양식 템플릿 생성
   */
  async createForm(company_code: string, payload: ApprovalFormPayload, createdByUid: string) {
    const db = getAdminDb();
    const data = {
      ...payload,
      is_active: payload.is_active ?? true,
      created_by: createdByUid,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    };

    const docRef = await db.collection('Companies').doc(company_code).collection('ApprovalForms').add(data);
    return { id: docRef.id, ...data };
  },

  /**
   * 결재 양식 템플릿 수정
   */
  async updateForm(company_code: string, formId: string, payload: Partial<ApprovalFormPayload>) {
    const db = getAdminDb();
    const docRef = db.collection('Companies').doc(company_code).collection('ApprovalForms').doc(formId);

    const updateData = {
      ...payload,
      updated_at: FieldValue.serverTimestamp(),
    };

    await docRef.update(updateData);
    return { id: formId, ...updateData };
  },

  /**
   * 결재 양식 템플릿 삭제
   */
  async deleteForm(company_code: string, formId: string) {
    const db = getAdminDb();
    await db.collection('Companies').doc(company_code).collection('ApprovalForms').doc(formId).delete();
    return { success: true, id: formId };
  }
};
