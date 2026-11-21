import { safeFetch } from '../outbound';

export interface BroadcastPayload {
  resource_type: string;
  resource_id: string;
  change_kind: string;
  event_version: number;
  channel_version: number;
}

export interface BroadcastMessage {
  topic: string;
  event: 'change';
  payload: BroadcastPayload;
  private: true;
}

export interface BroadcastConfig {
  url: string;
  serviceKey: string;
}

/**
 * Supabase Realtime Broadcast REST API로 변경 신호를 전송합니다.
 * 전달 보장: 최소 1회(At-least-once). 수신자는 event_version으로 중복을 무시해야 합니다.
 * 보안: serviceKey는 절대 로그에 남기지 않습니다.
 */
export async function sendBroadcast(
  cfg: BroadcastConfig,
  messages: BroadcastMessage[]
): Promise<boolean> {
  if (!cfg.url || !cfg.serviceKey || messages.length === 0) {
    return false;
  }

  const endpoint = `${cfg.url.replace(/\/+$/, '')}/realtime/v1/api/broadcast`;

  try {
    const res = await safeFetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: cfg.serviceKey,
        // 새 형식 secret 키(sb_secret_)는 JWT 가 아니므로 apikey 헤더로만 보낸다(Supabase 문서). Authorization 금지.
        'content-type': 'application/json',
      },
      body: JSON.stringify({ messages }),
      allowedKeys: ['messages', 'topic', 'event', 'payload', 'private', 'resource_type', 'resource_id', 'change_kind', 'event_version', 'channel_version'],
      signal: AbortSignal.timeout(5000),
    });

    return res.ok;
  } catch {
    // 키 및 헤더 정보 누출 방지를 위해 에러 원문을 로그에 싣지 않음
    return false;
  }
}
