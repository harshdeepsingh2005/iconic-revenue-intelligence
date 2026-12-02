import { db } from '@/lib/db';
import { getExternalSignalReadiness } from '@/lib/demand/live-demand';
import { isPmsBridgeConfigured } from '@/lib/pms-client';

export interface ProviderSyncResult {
  provider: string;
  status: 'Active' | 'ProxyFallback' | 'Disconnected' | 'Error';
  recordsIngested: number;
  message: string;
}

/**
 * External Competitor Market Provider Adapter.
 * Explicitly returns `Disconnected` when `MARKET_DATA_API_KEY` is absent —
 * NEVER substitutes internal peer ADR for external competitor pricing.
 */
export async function syncExternalCompetitorMarketProvider(): Promise<ProviderSyncResult> {
  const apiKey = process.env.MARKET_DATA_API_KEY;
  if (!apiKey) {
    await db.integrationConfig.upsert({
      where: { provider: 'CompetitorMarketFeed' },
      create: {
        provider: 'CompetitorMarketFeed',
        category: 'Market',
        status: 'Disconnected',
        lastTestedAt: new Date(),
        lastError: 'MARKET_DATA_API_KEY not configured.',
      },
      update: {
        status: 'Disconnected',
        lastTestedAt: new Date(),
        lastError: 'MARKET_DATA_API_KEY not configured.',
      },
    });
    return {
      provider: 'CompetitorMarketFeed',
      status: 'Disconnected',
      recordsIngested: 0,
      message: 'MARKET_DATA_API_KEY not configured. Competitor market observations remain unavailable.',
    };
  }

  return {
    provider: 'CompetitorMarketFeed',
    status: 'Active',
    recordsIngested: 0,
    message: 'External competitor feed credential present; configure vendor endpoint adapter.',
  };
}

export async function refreshIntegrationConfigsSnapshot() {
  const readiness = getExternalSignalReadiness();
  const pmsReady = isPmsBridgeConfigured();

  const records = [
    {
      provider: 'IconicPmsBridge',
      category: 'PMS',
      status: pmsReady ? 'Active' : 'Disconnected',
      lastError: pmsReady ? null : 'PMS_BASE_URL / PMS_API_SECRET not set in .env',
    },
    ...readiness.map((r) => ({
      provider: r.provider,
      category: r.category,
      status: r.status === 'MissingCredential' ? 'Disconnected' : r.status,
      lastError: r.status === 'MissingCredential' ? `${r.envVar} missing` : null,
    })),
  ];

  for (const rec of records) {
    await db.integrationConfig.upsert({
      where: { provider: rec.provider },
      create: {
        organisationId: 'org_iconic_spaces',
        provider: rec.provider,
        category: rec.category,
        status: rec.status,
        lastTestedAt: new Date(),
        lastError: rec.lastError,
      },
      update: {
        status: rec.status,
        lastTestedAt: new Date(),
        lastError: rec.lastError,
      },
    });
  }

  return db.integrationConfig.findMany({ orderBy: { category: 'asc' } });
}

