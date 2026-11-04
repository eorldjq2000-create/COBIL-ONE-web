export const getPortOneV2Token = () => {
  // PortOne V2 doesn't require a separate token request for basic API calls,
  // it uses the API Secret directly as a Bearer token.
  const apiSecret = process.env.PORTONE_API_SECRET;
  if (!apiSecret) {
    throw new Error('PortOne V2 API Secret is not configured.');
  }
  return apiSecret;
};

export const getPaymentInfoV2 = async (paymentId: string) => {
  const secret = getPortOneV2Token();

  const response = await fetch(`https://api.portone.io/payments/${paymentId}`, {
    method: 'GET',
    headers: {
      'Authorization': `PortOne ${secret}`
    }
  });

  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(`PortOne Payment Info Error: ${data.message || 'Unknown error'}`);
  }

  return data; // Returns V2 payment details
};

export interface CancelPaymentV2Options {
  amount?: number;
  currentCancellableAmount?: number;
}

export const cancelPaymentV2 = async (
  paymentId: string,
  reason: string,
  opts?: CancelPaymentV2Options
) => {
  const secret = getPortOneV2Token();

  const payload: Record<string, any> = { reason };
  if (opts) {
    if (opts.amount !== undefined) payload.amount = opts.amount;
    if (opts.currentCancellableAmount !== undefined) payload.currentCancellableAmount = opts.currentCancellableAmount;
  }

  const response = await fetch(`https://api.portone.io/payments/${paymentId}/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `PortOne ${secret}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(`PortOne Cancel Error: ${data.message || 'Unknown error'}`);
  }

  return data;
};

export const unschedulePortOnePaymentV2 = async (billingKey: string) => {
  const secret = getPortOneV2Token();

  const response = await fetch(`https://api.portone.io/billing-keys/${billingKey}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `PortOne ${secret}`
    }
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (data.message && data.message.includes('not found')) {
      return { success: true }; // Already deleted
    }
    throw new Error(`PortOne Unschedule Error: ${data.message || 'Unknown error'}`);
  }

  return { success: true };
};

// force rebuild to load new env vars 2
