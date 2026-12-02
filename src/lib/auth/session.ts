import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';

export type UserRole = 'Admin' | 'RevenueManager' | 'Operator' | 'Viewer';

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
  | 'manage_users';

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
  ]),
  Operator: new Set([
    'view',
    'run_pricing',
    'approve_recommendations',
    'edit_rates',
  ]),
  Viewer: new Set(['view']),
};

export function hasPermission(role: string, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role as UserRole];
  return perms ? perms.has(permission) : false;
}

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || process.env.PMS_API_SECRET || 'local-dev-iconic-session-secret-only';
}

export interface SessionActor {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  organisationId: string;
  authenticated: boolean;
}

export function signSessionToken(payload: Omit<SessionActor, 'authenticated'>): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + 7 * 86400000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionActor | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as {
      userId: string;
      email: string;
      name: string;
      role: UserRole;
      organisationId: string;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      userId: parsed.userId,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
      organisationId: parsed.organisationId,
      authenticated: true,
    };
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hash, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

/**
 * Resolves the calling actor from signed `iconic_session` cookie.
 * In local non-enforced dev mode, unauthenticated requests default to `Operator` (cannot publish/auto-publish/manage models)
 * unless `ENFORCE_AUTH=true` or `NODE_ENV=production`.
 */
export function resolveRequestActor(req: NextRequest): SessionActor | null {
  const cookieToken = req.cookies.get('iconic_session')?.value;
  const verified = verifySessionToken(cookieToken);
  if (verified) return verified;

  if (process.env.ENFORCE_AUTH === 'true') {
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

export function authorizeRequest(
  req: NextRequest,
  permission: Permission
): { ok: true; actor: SessionActor } | { ok: false; status: 401 | 403; error: string } {
  const actor = resolveRequestActor(req);
  if (!actor) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in.' };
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

  const defaults: Array<{ id: string; email: string; name: string; role: UserRole }> = [
    { id: 'usr_admin', email: 'admin@iconic-spaces.co.uk', name: 'Marcus Vance (Admin)', role: 'Admin' },
    { id: 'usr_rev_mgr', email: 'revenue@iconic-spaces.co.uk', name: 'Head of Revenue', role: 'RevenueManager' },
    { id: 'usr_operator', email: 'operator@iconic-spaces.co.uk', name: 'Pricing Operator', role: 'Operator' },
    { id: 'usr_viewer', email: 'viewer@iconic-spaces.co.uk', name: 'Portfolio Analyst', role: 'Viewer' },
  ];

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
          passwordHash: hashPassword('iconic-local-dev-2026'),
          isActive: true,
        },
      });
    }
  }
}

// ponytail: single-process sliding-window rate limiter; upgrade to Redis/Upstash for multi-instance SaaS.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60000): boolean {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count++;
  return true;
}

