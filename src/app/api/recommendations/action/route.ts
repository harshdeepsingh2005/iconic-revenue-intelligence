import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  approveRecommendations,
  editAndApproveRecommendation,
  publishRecommendationsViaPms,
  rejectRecommendation,
  rollbackPublishingJob,
} from '@/lib/publishing/service';

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('approve'),
    ids: z.array(z.string().min(1)).min(1),
    actor: z.string().min(1).default('operator@iconic-spaces.co.uk'),
  }),
  z.object({
    action: z.literal('edit_approve'),
    id: z.string().min(1),
    rate: z.number().finite().positive(),
    reason: z.string().max(240).optional(),
    actor: z.string().min(1).default('operator@iconic-spaces.co.uk'),
  }),
  z.object({
    action: z.literal('reject'),
    id: z.string().min(1),
    reason: z.string().max(240).default('Rejected during manual review'),
    actor: z.string().min(1).default('operator@iconic-spaces.co.uk'),
  }),
  z.object({
    action: z.literal('publish'),
    ids: z.array(z.string().min(1)).min(1),
    publishToChannels: z.boolean().default(false),
    actor: z.string().min(1).default('operator@iconic-spaces.co.uk'),
  }),
  z.object({
    action: z.literal('rollback'),
    jobId: z.string().min(1),
    actor: z.string().min(1).default('operator@iconic-spaces.co.uk'),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (input.action === 'approve') {
      const res = await approveRecommendations(input.ids, input.actor);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'edit_approve') {
      const res = await editAndApproveRecommendation(input.id, input.rate, input.actor, input.reason);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'reject') {
      const res = await rejectRecommendation(input.id, input.actor, input.reason);
      return NextResponse.json({ success: true, data: res });
    }
    if (input.action === 'publish') {
      const res = await publishRecommendationsViaPms({
        recommendationIds: input.ids,
        actor: input.actor,
        publishToChannels: input.publishToChannels,
      });
      return NextResponse.json({ success: true, data: res });
    }
    const res = await rollbackPublishingJob(input.jobId, input.actor);
    return NextResponse.json({ success: true, data: res });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}

