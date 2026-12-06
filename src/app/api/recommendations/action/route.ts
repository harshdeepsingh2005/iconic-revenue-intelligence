import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeActiveRequest, checkRateLimitAsync, getClientIp } from '@/lib/auth/session';
import {
  approveRecommendations,
  bulkEditAndApproveRecommendations,
  bulkRejectRecommendations,
  bulkUpsertPropertyOverrides,
  editAndApproveRecommendation,
  publishRecommendationsViaPms,
  rejectRecommendation,
  rollbackPublishingJob,
} from '@/lib/publishing/service';

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('approve'),
    ids: z.array(z.string().min(1)).min(1),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('edit_approve'),
    id: z.string().min(1),
    rate: z.number().finite().positive(),
    reason: z.string().max(240).optional(),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('bulk_edit_approve'),
    ids: z.array(z.string().min(1)).min(1),
    mode: z.enum(['fixed', 'pct_delta', 'gbp_delta']),
    value: z.number().finite(),
    reason: z.string().max(240).optional(),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('bulk_upsert_overrides'),
    propertyId: z.string().min(1),
    items: z
      .array(
        z.object({
          stayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          rate: z.number().finite().positive(),
        })
      )
      .min(1)
      .max(150),
    reason: z.string().max(240).optional(),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('reject'),
    id: z.string().min(1),
    reason: z.string().max(240).default('Rejected during manual review'),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('bulk_reject'),
    ids: z.array(z.string().min(1)).min(1),
    reason: z.string().max(240).default('Rejected during bulk calendar review'),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('publish'),
    ids: z.array(z.string().min(1)).min(1),
    publishToChannels: z.boolean().default(false),
    actor: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('rollback'),
    jobId: z.string().min(1),
    actor: z.string().min(1).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`action:${getClientIp(req)}`, 90, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const requiredPerm =
      input.action === 'publish' || input.action === 'rollback'
        ? 'publish_to_pms'
        : input.action === 'edit_approve' ||
          input.action === 'bulk_edit_approve' ||
          input.action === 'bulk_upsert_overrides'
        ? 'edit_rates'
        : 'approve_recommendations';

    const auth = await authorizeActiveRequest(req, requiredPerm);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    // Never trust client-supplied actor when session is authenticated
    const actor = auth.actor.authenticated
      ? auth.actor.email
      : input.actor || auth.actor.email;
    const orgId = auth.actor.organisationId;

    if (input.action === 'approve') {
      const res = await approveRecommendations(input.ids, actor, orgId);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'edit_approve') {
      const res = await editAndApproveRecommendation(input.id, input.rate, actor, input.reason, orgId);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'bulk_edit_approve') {
      const res = await bulkEditAndApproveRecommendations(
        input.ids,
        input.mode,
        input.value,
        actor,
        input.reason,
        orgId
      );
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'bulk_upsert_overrides') {
      const res = await bulkUpsertPropertyOverrides(
        input.propertyId,
        input.items,
        actor,
        input.reason,
        orgId
      );
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'reject') {
      const res = await rejectRecommendation(input.id, actor, input.reason, orgId);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'bulk_reject') {
      const res = await bulkRejectRecommendations(input.ids, actor, input.reason, orgId);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'publish') {
      const res = await publishRecommendationsViaPms({
        recommendationIds: input.ids,
        actor,
        publishToChannels: input.publishToChannels,
        organisationId: orgId,
      });
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'rollback') {
      const res = await rollbackPublishingJob(input.jobId, actor, orgId);
      return NextResponse.json({ success: true, data: res });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
