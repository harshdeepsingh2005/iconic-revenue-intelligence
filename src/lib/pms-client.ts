import crypto from 'crypto';

export interface PmsCommandPayload {
  idempotencyKey: string;
  commandType: 'APPLY_RATES' | 'ROLLBACK_RATES';
  actor: string;
  recommendationId?: string;
  approvalId?: string;
  publishToChannels: boolean;
  verifyReadBack: boolean;
  items: Array<{
    propertyId: string;
    date: string;
    rate: number;
    minStay?: number;
    reason?: string;
  }>;
}

export interface PmsCommandResponse {
  success: boolean;
  error?: string;
  data?: {
    success: boolean;
    idempotentReplay: boolean;
    idempotencyKey: string;
    commandType: 'APPLY_RATES' | 'ROLLBACK_RATES';
    appliedCount: number;
    propertyOutcomes: Array<{
      propertyId: string;
      pmsStatus: string;
      channelStatus: string;
      beds24RoomId?: number;
      mismatches?: Array<{ date: string; expectedRate: number; observedRate: number | null }>;
      error?: string;
    }>;
    rollbackItems: Array<{
      propertyId: string;
      date: string;
      previousRate: number | null;
      previousMinStay?: number;
      previousReason?: string;
    }>;
    executedAt: string;
  };
}

export function verifyPmsWebhookSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | null
): boolean {
  if (!secret || !signatureHeader) return false;
  const clean = signatureHeader.startsWith('sha256=')
    ? signatureHeader.slice(7).trim()
    : signatureHeader.trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(clean);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isPmsBridgeConfigured(): boolean {
  return Boolean(process.env.PMS_BASE_URL && process.env.PMS_API_SECRET);
}

export async function fetchPmsSnapshot(propertyId?: string) {
  const baseUrl = (process.env.PMS_BASE_URL || '').replace(/\/+$/, '');
  const secret = process.env.PMS_API_SECRET || '';
  if (!baseUrl || !secret) {
    throw new Error('PMS_BASE_URL and PMS_API_SECRET must be configured for live PMS snapshot sync.');
  }

  const url = new URL(`${baseUrl}/api/integrations/revenue/snapshot`);
  if (propertyId) url.searchParams.set('propertyId', propertyId);

  const res = await fetch(url.toString(), {
    headers: { 'x-revenue-key': secret },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => ({}))) as { success?: boolean; data?: unknown; error?: string };
  if (!res.ok || !json.success) {
    throw new Error(json.error || `PMS snapshot failed with HTTP ${res.status}`);
  }
  return json.data;
}

export async function dispatchPmsPricingCommand(payload: PmsCommandPayload): Promise<PmsCommandResponse> {
  const baseUrl = (process.env.PMS_BASE_URL || '').replace(/\/+$/, '');
  const secret = process.env.PMS_API_SECRET || '';
  if (!baseUrl || !secret) {
    return {
      success: false,
      error: 'PMS_BASE_URL / PMS_API_SECRET not configured. Command kept in local Approved state.',
    };
  }

  const res = await fetch(`${baseUrl}/api/integrations/revenue/commands`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-revenue-key': secret,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });

  const json = (await res.json().catch(() => ({}))) as PmsCommandResponse;
  if (!res.ok) {
    return {
      success: false,
      error: json.error || `PMS command rejected (HTTP ${res.status})`,
    };
  }
  return json;
}

