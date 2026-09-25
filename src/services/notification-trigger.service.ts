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
   * 수신자의 Users/{uid}/Notifications 하위 컬렉션에 문서를 생성하여 모바일 알림함 구독과 연동.
   */
  static async sendNotification(company_code: string, payload: NotificationPayload, transaction?: any) {
    const db = getFirestore();
    let targetUids: string[] = [];

    if (payload.recipients && payload.recipients.length > 0) {
      targetUids = Array.from(
        new Set(
          payload.recipients
            .map((u) => (typeof u === 'string' ? u.trim() : ''))
            .filter((u) => u.length > 0)
        )
      );
    } else {
      const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
      const uids = new Set<string>();
      usersSnap.forEach((doc) => {
        const data = doc.data();
        if (data && (data.role === 'master' || data.role === 'admin')) {
          const uid = doc.id?.trim();
          if (uid) uids.add(uid);
        }
      });
      targetUids = Array.from(uids);
    }

    if (targetUids.length === 0) {
      return;
    }

    const notifData: Record<string, any> = {
      title: payload.title,
      message: payload.message,
      body: payload.message,
      type: payload.type,
      company_code,
      is_read: false,
      created_at: FieldValue.serverTimestamp(),
    };

    if (payload.link !== undefined && payload.link !== null && payload.link !== '') {
      notifData.link = payload.link;
    }

    if (transaction) {
      for (const uid of targetUids) {
        const notifRef = db.collection('Users').doc(uid).collection('Notifications').doc();
        transaction.set(notifRef, notifData);
      }
    } else {
      const batch = db.batch();
      for (const uid of targetUids) {
        const notifRef = db.collection('Users').doc(uid).collection('Notifications').doc();
        batch.set(notifRef, notifData);
      }
      await batch.commit();
    }
  }
}
