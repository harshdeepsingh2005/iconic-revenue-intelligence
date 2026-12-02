import { z } from 'zod';
import { db } from '@/lib/db';
import { getExternalSignalReadiness } from '@/lib/demand/live-demand';
import { isPmsBridgeConfigured } from '@/lib/pms-client';

export type IntegrationProviderStatus =
  | 'Active'
  | 'PendingConfiguration'
  | 'ProxyFallback'
  | 'Disconnected'
  | 'Error';

export interface ProviderSyncResult {
  provider: string;
  status: IntegrationProviderStatus;
  recordsIngested: number;
  deduplicatedCount: number;
  message: string;
}

const CompetitorObservationInputSchema = z.object({
  propertyId: z.string().min(1).optional(),
  submarket: z.string().min(1),
  competitorName: z.string().min(1),
  stayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observedRate: z.number().finite().positive(),
  available: z.boolean().default(true),
  minStay: z.number().int().min(1).max(30).optional(),
  currency: z.string().length(3).default('GBP'),
  source: z.string().min(1),
  confidenceScore: z.number().min(0).max(1).default(0.8),
});

const CompetitorFeedPayloadSchema = z.object({
  observations: z.array(CompetitorObservationInputSchema),
});

export function validateCompetitorFeedPayload(payload: unknown) {
  return CompetitorFeedPayloadSchema.safeParse(payload);
}

/**
 * External Competitor Market Provider Adapter.
 * Enforces strict readiness:
 * - No API key -> Disconnected
 * - API key without endpoint URL -> PendingConfiguration (NEVER Active)
 * - Endpoint failure / timeout / schema mismatch -> Error
 * - HTTP 200 + valid schema + >= 1 persisted observation -> Active
 */
export async function syncExternalCompetitorMarketProvider(
  organisationId = 'org_iconic_spaces',
  fetcher: typeof fetch = fetch
): Promise<ProviderSyncResult> {
  const apiKey = process.env.MARKET_DATA_API_KEY?.trim();
  const endpointUrl = process.env.MARKET_DATA_API_URL?.trim();

  const updateConfig = async (
    status: IntegrationProviderStatus,
    lastError: string | null,
    synced = false
  ) => {
    await db.integrationConfig.upsert({
      where: { organisationId_provider: { organisationId, provider: 'CompetitorMarketFeed' } },
      create: {
        organisationId,
        provider: 'CompetitorMarketFeed',
        category: 'Market',
        status,
        lastTestedAt: new Date(),
        lastSyncAt: synced ? new Date() : null,
        lastError,
      },
      update: {
        status,
        lastTestedAt: new Date(),
        ...(synced ? { lastSyncAt: new Date() } : {}),
        lastError,
      },
    });
  };

  if (!apiKey) {
    const msg = 'MARKET_DATA_API_KEY not configured.';
    await updateConfig('Disconnected', msg);
    return {
      provider: 'CompetitorMarketFeed',
      status: 'Disconnected',
      recordsIngested: 0,
      deduplicatedCount: 0,
      message: 'MARKET_DATA_API_KEY not configured. Competitor market observations remain unavailable.',
    };
  }

  if (!endpointUrl) {
    const msg = 'MARKET_DATA_API_KEY present, but MARKET_DATA_API_URL is missing.';
    await updateConfig('PendingConfiguration', msg);
    return {
      provider: 'CompetitorMarketFeed',
      status: 'PendingConfiguration',
      recordsIngested: 0,
      deduplicatedCount: 0,
      message: msg,
    };
  }

  try {
    const res = await fetcher(endpointUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const msg = `Provider HTTP ${res.status} ${res.statusText}`;
      await updateConfig('Error', msg);
      return {
        provider: 'CompetitorMarketFeed',
        status: 'Error',
        recordsIngested: 0,
        deduplicatedCount: 0,
        message: msg,
      };
    }

    const json = await res.json().catch(() => null);
    const parsed = validateCompetitorFeedPayload(json);
    if (!parsed.success) {
      const msg = `Malformed provider response: ${parsed.error.issues.map((i) => i.message).join('; ')}`;
      await updateConfig('Error', msg);
      return {
        provider: 'CompetitorMarketFeed',
        status: 'Error',
        recordsIngested: 0,
        deduplicatedCount: 0,
        message: msg,
      };
    }

    const items = parsed.data.observations;
    if (items.length === 0) {
      const msg = 'Provider responded HTTP 200 with 0 observations.';
      await updateConfig('Error', msg);
      return {
        provider: 'CompetitorMarketFeed',
        status: 'Error',
        recordsIngested: 0,
        deduplicatedCount: 0,
        message: msg,
      };
    }

    let recordsIngested = 0;
    let deduplicatedCount = 0;
    const now = new Date();

    for (const obs of items) {
      const existing = await db.competitorObservation.findFirst({
        where: {
          organisationId,
          submarket: obs.submarket,
          competitorName: obs.competitorName,
          stayDate: obs.stayDate,
        },
        select: { id: true },
      });

      if (existing) {
        await db.competitorObservation.update({
          where: { id: existing.id },
          data: {
            observedRate: obs.observedRate,
            available: obs.available,
            minStay: obs.minStay ?? null,
            source: obs.source,
            confidenceScore: obs.confidenceScore,
            observedAt: now,
          },
        });
        deduplicatedCount++;
      } else {
        await db.competitorObservation.create({
          data: {
            organisationId,
            propertyId: obs.propertyId ?? null,
            submarket: obs.submarket,
            competitorName: obs.competitorName,
            stayDate: obs.stayDate,
            observedRate: obs.observedRate,
            available: obs.available,
            minStay: obs.minStay ?? null,
            currency: obs.currency,
            source: obs.source,
            confidenceScore: obs.confidenceScore,
            observedAt: now,
          },
        });
        recordsIngested++;
      }
    }

    await updateConfig('Active', null, true);
    return {
      provider: 'CompetitorMarketFeed',
      status: 'Active',
      recordsIngested,
      deduplicatedCount,
      message: `Ingested ${recordsIngested} new and updated ${deduplicatedCount} competitor observations.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Competitor provider request failed';
    await updateConfig('Error', msg);
    return {
      provider: 'CompetitorMarketFeed',
      status: 'Error',
      recordsIngested: 0,
      deduplicatedCount: 0,
      message: msg,
    };
  }
}

export async function refreshIntegrationConfigsSnapshot(organisationId = 'org_iconic_spaces') {
  const readiness = getExternalSignalReadiness();
  const pmsReady = isPmsBridgeConfigured();

  const records: Array<{
    provider: string;
    category: string;
    status: IntegrationProviderStatus;
    lastError: string | null;
  }> = [
    {
      provider: 'IconicPmsBridge',
      category: 'PMS',
      status: pmsReady ? 'Active' : 'Disconnected',
      lastError: pmsReady ? null : 'PMS_BASE_URL / PMS_API_SECRET not set in .env',
    },
    ...readiness.map((r) => ({
      provider: r.provider,
      category: r.category,
      status: (r.status === 'MissingCredential'
        ? 'Disconnected'
        : r.status === 'Active'
        ? 'PendingConfiguration'
        : r.status) as IntegrationProviderStatus,
      lastError:
        r.status === 'MissingCredential'
          ? `${r.envVar} missing`
          : r.status === 'Active'
          ? 'Credential present; live sync verification pending.'
          : null,
    })),
  ];

  for (const rec of records) {
    await db.integrationConfig.upsert({
      where: { organisationId_provider: { organisationId, provider: rec.provider } },
      create: {
        organisationId,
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

  return db.integrationConfig.findMany({
    where: { organisationId },
    orderBy: { category: 'asc' },
  });
}
