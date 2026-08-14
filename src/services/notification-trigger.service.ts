import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export interface NotificationPayload {
  title: string;
  message: string;
  type: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS';
  link?: string;
  recipients?: string[]; // uid array. if empty, broadcast to company admins
}

export class NotificationTriggerService {
  /**
   * 이벤트 알림 문서 생성
   * 프론트엔드의 onSnapshot 리스너가 해당 컬렉션을 구독 중이므로 자동 토스트 팝업 트리거됨.
   */
  static async sendNotification(company_code: string, payload: NotificationPayload, transaction?: any) {
    const db = getFirestore();
    const notifRef = db.collection('Companies').doc(company_code).collection('Notifications').doc();
    
    const notifData = {
      ...payload,
      is_read: false,
      created_at: FieldValue.serverTimestamp(),
    };

    if (transaction) {
      transaction.set(notifRef, notifData);
    } else {
      await notifRef.set(notifData);
    }
  }
}
