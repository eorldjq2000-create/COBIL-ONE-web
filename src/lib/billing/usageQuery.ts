import { Firestore } from 'firebase-admin/firestore';

export interface UsageStamp {
  at: Date | null;
  path: string;
  uid: string;
  kind?: string;
  module?: string;
}

export async function loadUsageSince(
  db: Firestore,
  company_code: string,
  from: Date
): Promise<{
  writes: UsageStamp[];
  downloads: UsageStamp[];
  aiCalls: number;
}> {
  const compRef = db.collection('Companies').doc(company_code);
  const usageSnap = await compRef.collection('BillingUsage').doc('last').get();
  
  const writes: UsageStamp[] = [];
  const downloads: UsageStamp[] = [];
  
  if (usageSnap.exists) {
    const data = usageSnap.data() || {};
    
    if (data.last_write && data.last_write.at && data.last_write.at.toDate() > from) {
      writes.push({
        at: data.last_write.at.toDate(),
        path: data.last_write.path || '',
        uid: data.last_write.uid || '',
        module: data.last_write.module
      });
    }

    if (data.modules) {
      for (const m of Object.keys(data.modules)) {
        const modStamp = data.modules[m];
        if (modStamp && modStamp.at && modStamp.at.toDate() > from) {
          if (modStamp.kind === 'DOWNLOAD') {
            downloads.push({
              at: modStamp.at.toDate(),
              path: modStamp.path || '',
              uid: modStamp.uid || '',
              module: m
            });
          } else {
            writes.push({
              at: modStamp.at.toDate(),
              path: modStamp.path || '',
              uid: modStamp.uid || '',
              module: m
            });
          }
        }
      }
    }

    if (data.last_download && data.last_download.at && data.last_download.at.toDate() > from) {
      downloads.push({
        at: data.last_download.at.toDate(),
        path: data.last_download.path || '',
        uid: data.last_download.uid || ''
      });
    }
  }

  const aiSnap = await compRef.collection('CoinTransactions')
    .where('created_at', '>', from)
    .limit(100)
    .get();

  let aiCalls = 0;
  for (const doc of aiSnap.docs) {
    if (doc.data().type === 'USAGE') {
      aiCalls++;
    }
  }

  return {
    writes,
    downloads,
    aiCalls
  };
}
