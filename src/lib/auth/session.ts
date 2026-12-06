import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';

export const USER_ROLES = ['Admin', 'RevenueManager', 'Operator', 'Viewer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export function isValidUserRole(role: unknown): role is UserRole {
  return typeof role === 'string' && (USER_ROLES as readonly string[]).includes(role);
}

export type Permission =
  | 'view'
  | 'run_pricing'
  | 'approve_recommendations'
  | 'edit_rates'
  | 'publish_to_pms'
  | 'manage_rules'
  | 'toggle_auto_publish'
  | 'emergency_pause'
  | 'manage_models'
  | 'manage_users'
  | 'sync_pms';

const ROLE_PERMISSIONS: Record<UserRole, Set<Permission>> = {
  Admin: new Set([
    'view',
    'run_pricing',
    'approve_recommendations',
    'edit_rates',
    'publish_to_pms',
    'manage_rules',
    'toggle_auto_publish',
    'emergency_pause',
    'manage_models',
    'manage_users',
    'sync_pms',
  ]),
  RevenueManager: new Set([
    'view',
    'run_pricing',
    'approve_recommendations',
    'edit_rates',
    'publish_to_pms',
    'manage_rules',
    'toggle_auto_publish',
    'emergency_pause',
    'manage_models',
    'sync_pms',
  ]),
  Operator: new Set(['view', 'run_pricing', 'approve_recommendations', 'edit_rates']),
  Viewer: new Set(['view']),
};

export function hasPermission(role: string, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role as UserRole];
  return perms ? perms.has(permission) : false;
}

export function isAuthEnforced(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.ENFORCE_AUTH === 'true';
}

export function isDevRoleSwitchAllowed(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.ENFORCE_AUTH !== 'true' &&
    process.env.ALLOW_DEV_ROLE_SWITCH !== 'false'
  );
}

// Ephemeral per-process dev secret generated once if SESSION_SECRET is unset outside production
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32) {
      throw new Error(
        'SECURITY_CONFIG_ERROR: SESSION_SECRET must be set to at least 32 characters in production.'
      );
    }
    return configured;
  }
  return configured && configured.length >= 16 ? configured : EPHEMERAL_DEV_SECRET;
}

export interface SessionActor {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  organisationId: string;
  authenticated: boolean;
  tokenVersion?: number;
}

export function signSessionToken(
  payload: Omit<SessionActor, 'authenticated'>,
  ttlMs = 7 * 86400000
): string {
  const now = Date.now();
  const body = Buffer.from(
    JSON.stringify({
      userId: payload.userId,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      organisationId: payload.organisationId,
      tokenVersion: payload.tokenVersion ?? 0,
      iat: now,
      exp: now + ttlMs,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionActor | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  let secret: string;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as {
      userId?: unknown;
      email?: unknown;
      name?: unknown;
      role?: unknown;
      organisationId?: unknown;
      exp?: unknown;
      iat?: unknown;
      tokenVersion?: unknown;
    };
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string' ||
      !isValidUserRole(parsed.role) ||
      typeof parsed.organisationId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (typeof parsed.iat === 'number' && parsed.iat > Date.now() + 60_000) {
      return null;
    }
    return {
      userId: parsed.userId,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
      organisationId: parsed.organisationId,
      tokenVersion: typeof parsed.tokenVersion === 'number' ? parsed.tokenVersion : 0,
      authenticated: true,
    };
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `pbkdf2$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith('pbkdf2$')) {
    const [, salt, hash] = storedHash.split('$');
    if (!salt || !hash) return false;
    const derived = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512');
    const target = Buffer.from(hash, 'hex');
    if (derived.length !== target.length) return false;
    return crypto.timingSafeEqual(derived, target);
  }
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const target = Buffer.from(hash, 'hex');
    if (derived.length !== target.length) return false;
    return crypto.timingSafeEqual(derived, target);
  } catch {
    return false;
  }
}

export function verifyCsrfOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const hasSessionCookie = Boolean(req.cookies.get('iconic_session')?.value);
  if (!hasSessionCookie && process.env.NODE_ENV !== 'production') {
    return true;
  }

  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  const allowedAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (host && originHost === host) return true;
      if (allowedAppUrl && new URL(allowedAppUrl).host === originHost) return true;
      return false;
    } catch {
      return false;
    }
  }

  // Fallback to sec-fetch-site when Origin header is omitted
  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }
  return true;
}

export function getClientIp(req: NextRequest): string {
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      return forwarded.split(',')[0].trim() || 'unknown';
    }
    const realIp = req.headers.get('x-real-ip');
    if (realIp) return realIp.trim();
  }
  return 'direct-client';
}

/**
 * Resolves the calling actor from signed `iconic_session` cookie.
 * Fails closed whenever `NODE_ENV === 'production'` or `ENFORCE_AUTH === 'true'`.
 */
export function resolveRequestActor(req: NextRequest): SessionActor | null {
  if (process.env.NODE_ENV === 'production') {
    // Ensure production configuration is valid before accepting any session
    getSessionSecret();
  }

  const cookieToken = req.cookies.get('iconic_session')?.value;
  const verified = verifySessionToken(cookieToken);
  if (verified) return verified;

  if (isAuthEnforced()) {
    return null;
  }

  return {
    userId: 'local_operator',
    email: 'operator@iconic-spaces.co.uk',
    name: 'Local Operator (Unauthenticated Dev)',
    role: 'Operator',
    organisationId: 'org_iconic_spaces',
    authenticated: false,
  };
}

/**
 * Synchronous RBAC check (for contexts without DB user-lookup; prefer `authorizeActiveRequest` in API routes).
 */
export function authorizeRequest(
  req: NextRequest,
  permission: Permission
): { ok: true; actor: SessionActor } | { ok: false; status: 401 | 403; error: string } {
  let actor: SessionActor | null;
  try {
    actor = resolveRequestActor(req);
  } catch {
    return { ok: false, status: 401, error: 'Server authentication configuration error.' };
  }
  if (!actor) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in.' };
  }
  if (!verifyCsrfOrigin(req)) {
    return { ok: false, status: 403, error: 'CSRF origin check failed.' };
  }
  if (!hasPermission(actor.role, permission)) {
    return {
      ok: false,
      status: 403,
      error: `Role '${actor.role}' lacks '${permission}' permission. Sign in as RevenueManager or Admin.`,
    };
  }
  return { ok: true, actor };
}

/**
 * Full server-side authorization: validates session, CSRF origin, DB user active status,
 * current DB role (revoking stale elevated tokens immediately), and RBAC permission.
 */
export async function authorizeActiveRequest(
  req: NextRequest,
  permission: Permission
): Promise<{ ok: true; actor: SessionActor } | { ok: false; status: 401 | 403 | 500; error: string }> {
  let actor: SessionActor | null;
  try {
    actor = resolveRequestActor(req);
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err instanceof Error ? err.message : 'Server authentication configuration error.',
    };
  }

  if (!actor) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in.' };
  }
  if (!verifyCsrfOrigin(req)) {
    return { ok: false, status: 403, error: 'CSRF origin verification failed.' };
  }

  if (actor.authenticated) {
    const dbUser = await db.user.findUnique({
      where: { id: actor.userId },
      select: { id: true, email: true, name: true, role: true, organisationId: true, isActive: true },
    });
    if (!dbUser || !dbUser.isActive || dbUser.organisationId !== actor.organisationId) {
      return { ok: false, status: 401, error: 'Session revoked or user account is inactive.' };
    }
    if (!isValidUserRole(dbUser.role)) {
      return { ok: false, status: 403, error: 'User role is invalid.' };
    }
    actor = {
      userId: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
      organisationId: dbUser.organisationId,
      authenticated: true,
    };
  }

  if (!hasPermission(actor.role, permission)) {
    return {
      ok: false,
      status: 403,
      error: `Role '${actor.role}' lacks '${permission}' permission. Sign in as RevenueManager or Admin.`,
    };
  }

  return { ok: true, actor };
}

export async function ensureDefaultOrgAndUsers() {
  // Never seed shared development accounts or default passwords in production
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  await db.organisation.upsert({
    where: { id: 'org_iconic_spaces' },
    create: {
      id: 'org_iconic_spaces',
      name: 'Iconic Spaces Cardiff Ltd.',
      timezone: 'Europe/London',
      currency: 'GBP',
      planTier: 'Enterprise',
    },
    update: {},
  });

  if (process.env.ALLOW_DEV_SEED === 'false') return;

  const defaults: Array<{ id: string; email: string; name: string; role: UserRole }> = [
    { id: 'usr_admin', email: 'admin@iconic-spaces.co.uk', name: 'Marcus Vance (Admin)', role: 'Admin' },
    { id: 'usr_rev_mgr', email: 'revenue@iconic-spaces.co.uk', name: 'Head of Revenue', role: 'RevenueManager' },
    { id: 'usr_operator', email: 'operator@iconic-spaces.co.uk', name: 'Pricing Operator', role: 'Operator' },
    { id: 'usr_viewer', email: 'viewer@iconic-spaces.co.uk', name: 'Portfolio Analyst', role: 'Viewer' },
  ];

  const devPassword = process.env.DEV_SEED_PASSWORD || 'iconic-local-dev-2026';

  for (const u of defaults) {
    const existing = await db.user.findUnique({ where: { email: u.email } });
    if (!existing) {
      await db.user.create({
        data: {
          id: u.id,
          organisationId: 'org_iconic_spaces',
          email: u.email,
          name: u.name,
          role: u.role,
          passwordHash: hashPassword(devPassword),
          isActive: true,
        },
      });
    }
  }
}

// Local development fallback sliding-window bucket map (used when UPSTASH_REDIS_REST_URL is not configured)
const buckets = new Map<string, { count: number; resetAt: number }>();

const MAX_MEMORY_BUCKETS = 2000;

export function pruneRateLimitBuckets(now = Date.now()): number {
  let removed = 0;
  for (const [k, v] of buckets.entries()) {
    if (v.resetAt <= now) {
      buckets.delete(k);
      removed++;
    }
  }
  if (buckets.size > MAX_MEMORY_BUCKETS) {
    const excess = buckets.size - MAX_MEMORY_BUCKETS;
    const keys = buckets.keys();
    for (let i = 0; i < excess; i++) {
      const next = keys.next();
      if (next.done) break;
      buckets.delete(next.value);
      removed++;
    }
  }
  return removed;
}

interface KvBinding {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

function getRateLimitKv(): KvBinding | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getCloudflareContext } = require('@opennextjs/cloudflare');
    const ctx = getCloudflareContext({ async: false });
    if (ctx?.env?.RATE_LIMIT_KV) {
      return ctx.env.RATE_LIMIT_KV as KvBinding;
    }
  } catch {
    // Not running inside Cloudflare Worker
  }
  return null;
}

export function getRateLimiterHealth() {
  const redisConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
  const kvConfigured = Boolean(getRateLimitKv());
  return {
    redisConfigured,
    kvConfigured,
    mode: redisConfigured
      ? 'redis_fail_closed_in_prod'
      : kvConfigured
      ? 'cloudflare_kv_distributed'
      : process.env.NODE_ENV === 'production'
      ? 'memory_unconfigured_prod'
      : 'memory_dev',
    memoryBucketCount: buckets.size,
  };
}

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60000): boolean {
  const now = Date.now();
  const safeKey = key.slice(0, 128);
  if (buckets.size >= MAX_MEMORY_BUCKETS) {
    pruneRateLimitBuckets(now);
  }
  const entry = buckets.get(safeKey);
  if (!entry || entry.resetAt <= now) {
    buckets.set(safeKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count++;
  return true;
}

export type RateLimitBackend =
  | 'redis'
  | 'redis_unavailable'
  | 'cloudflare_kv'
  | 'memory'
  | 'memory_fallback';

/**
 * Shared rate limiter using Upstash Redis REST API when configured.
 * In production, if Redis is configured and fails/times out/returns malformed data,
 * fails closed (`allowed: false`, `backend: 'redis_unavailable'`) instead of silently
 * downgrading to per-process memory.
 */
export async function checkRateLimitAsync(
  key: string,
  maxRequests = 60,
  windowMs = 60000,
  options?: { fetcher?: typeof fetch; failClosedOnRedisOutage?: boolean }
): Promise<{ allowed: boolean; backend: RateLimitBackend }> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const safeKey = key.slice(0, 128);
  const fetcher = options?.fetcher ?? fetch;
  const failClosed = options?.failClosedOnRedisOutage ?? process.env.NODE_ENV === 'production';

  if (redisUrl && redisToken) {
    try {
      const bucketKey = `rl:${safeKey}:${Math.floor(Date.now() / windowMs)}`;
      const res = await fetcher(`${redisUrl.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', bucketKey],
          ['PEXPIRE', bucketKey, windowMs],
        ]),
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as Array<{ result?: unknown }> | null;
        const rawCount = data?.[0]?.result;
        if (typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 1) {
          return { allowed: rawCount <= maxRequests, backend: 'redis' };
        }
      }
      if (failClosed) {
        return { allowed: false, backend: 'redis_unavailable' };
      }
      return { allowed: checkRateLimit(safeKey, maxRequests, windowMs), backend: 'memory_fallback' };
    } catch {
      if (failClosed) {
        return { allowed: false, backend: 'redis_unavailable' };
      }
      return { allowed: checkRateLimit(safeKey, maxRequests, windowMs), backend: 'memory_fallback' };
    }
  }

  const kv = getRateLimitKv();
  if (kv) {
    try {
      const bucketKey = `rl:${safeKey}:${Math.floor(Date.now() / windowMs)}`;
      const currentRaw = await kv.get(bucketKey);
      const nextCount = (currentRaw ? parseInt(currentRaw, 10) || 0 : 0) + 1;
      await kv.put(bucketKey, String(nextCount), {
        expirationTtl: Math.max(60, Math.ceil(windowMs / 1000)),
      });
      return { allowed: nextCount <= maxRequests, backend: 'cloudflare_kv' };
    } catch {
      return { allowed: checkRateLimit(safeKey, maxRequests, windowMs), backend: 'memory_fallback' };
    }
  }

  return { allowed: checkRateLimit(safeKey, maxRequests, windowMs), backend: 'memory' };
}
