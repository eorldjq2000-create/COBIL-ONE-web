import { withCronRun } from '@/lib/cron/withCronRun';
import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { kstMidnight } from '@/lib/kst';

async function handleGet(req: Request) {
  try {
    // Check auth header if needed for cron security
    const authHeader = req.headers.get('authorization');
    if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get feedbacks from yesterday
    const yesterday = kstMidnight(1);
    const today = kstMidnight(0);


    const feedbacksSnap = await adminDb.collection('AiFeedbacks')
      .where('created_at', '>=', yesterday)
      .get();

    let positiveCount = 0;
    let negativeCount = 0;
    let correctionReasons: string[] = [];

    feedbacksSnap.forEach((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const data = doc.data();
      // In-memory filter for upper bound
      if (data.created_at && data.created_at.toDate() >= today) return;

      if (data.type === 'positive') positiveCount++;
      if (data.type === 'negative') {
        negativeCount++;
        if (data.reason) correctionReasons.push(data.reason);
      }
    });

    const totalCount = positiveCount + negativeCount;
    const accuracy = totalCount > 0 ? Math.round((positiveCount / totalCount) * 100) : 100;

    const message = `
🤖 *코빌원 AI 에이전트 일일 브리핑* 🤖
날짜: ${yesterday.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}

*1. 피드백 수집 현황*
- 총 피드백 수: ${totalCount}건
- 긍정 피드백 (👍): ${positiveCount}건
- 부정 피드백 (👎): ${negativeCount}건
- *AI 정확도*: ${accuracy}%

*2. 학습 및 교정 동향*
${negativeCount > 0 ? `- 주요 보완 사유:\n  • ${correctionReasons.slice(0, 5).join('\n  • ')}` : '- 새로운 보완 사유가 없습니다.'}

해당 부정 피드백들은 \`local_ai_training_set.jsonl\`에 반영되어 다음 모델 파인튜닝 시 훈련 데이터로 활용됩니다.
    `;

    // Send to Telegram
    const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN;
    const telegramChatId = process.env.TELEGRAM_CHAT_ID;

    if (telegramBotToken && telegramChatId) {
      await fetchWithTimeout(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: telegramChatId,
          text: message,
          parse_mode: 'Markdown'
        })
      }, 10000);
    } else {
      console.warn("텔레그램 봇 토큰이나 챗 ID가 설정되지 않아 발송을 건너뜁니다.");
    }

    return NextResponse.json({ success: true, message: 'Briefing sent' });
  } catch (error: any) {
    return apiError(error);
  }
}

export const GET = withCronRun('daily-briefing', handleGet);
