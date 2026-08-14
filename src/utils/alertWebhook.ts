export interface AlertContext {
  reqUrl?: string;
  ip?: string;
  user_id?: string;
  // eslint-disable-next-line no-restricted-syntax -- 레거시 호출 호환성 유지
  userId?: string;
  company_code?: string;
  // eslint-disable-next-line no-restricted-syntax -- 레거시 호출 호환성 유지
  companyCode?: string;
  action?: string;
}

export async function sendSecurityAlert(message: string, context?: AlertContext) {
  const discordUrl = process.env.DISCORD_WEBHOOK_URL;
  const slackUrl = process.env.SLACK_WEBHOOK_URL;

  if (!discordUrl && !slackUrl) {
    console.warn("Security alert triggered, but no webhook URL configured:", message, context);
    return;
  }

  const timestamp = new Date().toISOString();
  // eslint-disable-next-line no-restricted-syntax -- 레거시 호출 호환성 유지
  const user_id = context?.user_id || context?.userId || 'N/A';
  // eslint-disable-next-line no-restricted-syntax -- 레거시 호출 호환성 유지
  const company_code = context?.company_code || context?.companyCode || 'N/A';
  
  // Format for Slack (Blocks)
  const slackPayload = {
    text: `🚨 Security Alert: ${message}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*🚨 Security Alert*\n${message}`
        }
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Time:*\n${timestamp}` },
          { type: "mrkdwn", text: `*IP:*\n${context?.ip || 'Unknown'}` },
          { type: "mrkdwn", text: `*URL:*\n${context?.reqUrl || 'N/A'}` },
          { type: "mrkdwn", text: `*User ID:*\n${user_id}` },
          { type: "mrkdwn", text: `*Company Code:*\n${company_code}` },
          { type: "mrkdwn", text: `*Action:*\n${context?.action || 'N/A'}` }
        ]
      }
    ]
  };

  // Format for Discord (Embeds)
  const discordPayload = {
    content: "🚨 **Security Alert Triggered**",
    embeds: [{
      title: "Intrusion Detection System (IDS)",
      description: message,
      color: 16711680, // Red
      fields: [
        { name: "Time", value: timestamp, inline: true },
        { name: "IP", value: context?.ip || 'Unknown', inline: true },
        { name: "URL", value: context?.reqUrl || 'N/A', inline: false },
        { name: "User ID", value: user_id, inline: true },
        { name: "Company Code", value: company_code, inline: true },
        { name: "Action", value: context?.action || 'N/A', inline: true }
      ]
    }]
  };

  try {
    const promises = [];
    if (slackUrl) {
      promises.push(fetch(slackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(slackPayload)
      }).catch(e => console.error("Slack Webhook failed", e)));
    }
    if (discordUrl) {
      promises.push(fetch(discordUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(discordPayload)
      }).catch(e => console.error("Discord Webhook failed", e)));
    }

    await Promise.allSettled(promises);
  } catch (err) {
    console.error("Failed to send security alert webhooks", err);
  }
}
