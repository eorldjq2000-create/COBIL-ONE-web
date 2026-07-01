import { NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase-admin';
import { getSecurityRules } from 'firebase-admin/security-rules';

export async function POST(req: Request) {
  try {
    const { rules, secret } = await req.json();
    
    // 단순 보안용 토큰 (AI 에이전트 전용)
    if (secret !== 'antigravity-secret-agent-key') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!rules) {
      return NextResponse.json({ error: 'No rules provided' }, { status: 400 });
    }

    const app = getAdminApp();
    const rulesClient = getSecurityRules(app);
    
    // 파이어베이스에 규칙 배포
    await rulesClient.releaseFirestoreRulesetFromSource(rules);
    
    return NextResponse.json({ success: true, message: 'Rules successfully deployed to Firebase.' });
  } catch (error: any) {
    console.error('Failed to deploy rules:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
