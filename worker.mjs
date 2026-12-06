import openNextHandler from './.open-next/worker.js';

const worker = {
  fetch: openNextHandler.fetch,

  async scheduled(_controller, env, ctx) {
    const baseUrl = (env.NEXT_PUBLIC_APP_URL || 'https://pricing.iconicspaces.co').replace(/\/$/, '');
    const secret = env.CRON_SECRET || env.SESSION_SECRET || '';
    if (!secret) {
      console.error('Monthly cron skipped: CRON_SECRET / SESSION_SECRET not configured');
      return;
    }

    ctx.waitUntil(
      (async () => {
        try {
          const listRes = await fetch(`${baseUrl}/api/cron/monthly-pricing`, {
            headers: { 'x-cron-secret': secret },
          });
          if (!listRes.ok) {
            console.error('Monthly cron list failed:', listRes.status);
            return;
          }
          const listJson = await listRes.json();
          const props = listJson?.data?.properties || [];

          // Generate full 4 months (120 days) across all active properties in 30-day passes
          for (const p of props) {
            for (const startOffsetDays of [0, 30, 60, 90]) {
              await fetch(`${baseUrl}/api/cron/monthly-pricing`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-cron-secret': secret,
                },
                body: JSON.stringify({
                  propertyId: p.id,
                  startOffsetDays,
                  horizonDays: 30,
                }),
              }).catch(() => null);
            }
          }
        } catch (err) {
          console.error('Monthly cron execution error:', err);
        }
      })()
    );
  },
};

export default worker;
