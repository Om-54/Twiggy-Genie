import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { CommerceError } from '@/lib/guardrails/errors';

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const HIGH_VALUE_THRESHOLD_RUPEES = 2000;

export interface ConfirmationTokenClaims {
  jti: string;
  userId: string;
  cartId: string;
  restaurantId: string;
  cartVersion: number;
  cartHash: string;
  preferencesHash: string;
  passportSignature: string;
  deliveryAddress?: string;
  totalRupees: number;
  stage: 1 | 2;
  expiresAtIso: string;
}

function getHmacSecret(): string {
  const configured = process.env.CONFIRMATION_HMAC_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CONFIRMATION_HMAC_SECRET must be configured in production.');
  }
  return 'twiggy-genie-dev-hmac-secret-do-not-use-in-prod';
}

export function hashConfirmationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function signEncodedPayload(encodedPayload: string): string {
  return createHmac('sha256', getHmacSecret())
    .update(encodedPayload)
    .digest('hex');
}

export function mintConfirmationToken(
  input: Omit<ConfirmationTokenClaims, 'jti' | 'expiresAtIso'> & {
    ttlMs?: number;
  }
): {
  confirmationId: string;
  tokenHash: string;
  claims: ConfirmationTokenClaims;
} {
  const ttlMs = input.ttlMs ?? CONFIRMATION_TTL_MS;
  const claims: ConfirmationTokenClaims = {
    jti: randomUUID(),
    userId: input.userId,
    cartId: input.cartId,
    restaurantId: input.restaurantId,
    cartVersion: input.cartVersion,
    cartHash: input.cartHash,
    preferencesHash: input.preferencesHash,
    passportSignature: input.passportSignature,
    ...(input.deliveryAddress !== undefined ? { deliveryAddress: input.deliveryAddress } : {}),
    totalRupees: input.totalRupees,
    stage: input.stage,
    expiresAtIso: new Date(Date.now() + ttlMs).toISOString(),
  };

  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = signEncodedPayload(encoded);
  const confirmationId = `tgconf_${encoded}.${sig}`;

  return {
    confirmationId,
    tokenHash: hashConfirmationToken(confirmationId),
    claims,
  };
}

export function verifyConfirmationTokenSignature(
  confirmationId: string
): ConfirmationTokenClaims {
  if (!confirmationId.startsWith('tgconf_')) {
    throw new CommerceError('INVALID_CONFIRMATION', 'Malformed confirmation ID.');
  }

  const body = confirmationId.slice('tgconf_'.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === body.length - 1) {
    throw new CommerceError('INVALID_CONFIRMATION', 'Malformed confirmation ID.');
  }

  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  const expectedSig = signEncodedPayload(encoded);

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new CommerceError('INVALID_CONFIRMATION', 'Invalid confirmation signature.');
  }

  let claims: ConfirmationTokenClaims;
  try {
    const raw = Buffer.from(encoded, 'base64url').toString('utf8');
    claims = JSON.parse(raw) as ConfirmationTokenClaims;
  } catch {
    throw new CommerceError('INVALID_CONFIRMATION', 'Corrupted confirmation payload.');
  }

  if (
    !claims ||
    typeof claims.jti !== 'string' ||
    typeof claims.userId !== 'string' ||
    typeof claims.cartId !== 'string' ||
    typeof claims.cartHash !== 'string' ||
    typeof claims.preferencesHash !== 'string' ||
    typeof claims.passportSignature !== 'string' ||
    typeof claims.totalRupees !== 'number' ||
    (claims.stage !== 1 && claims.stage !== 2) ||
    typeof claims.expiresAtIso !== 'string'
  ) {
    throw new CommerceError('INVALID_CONFIRMATION', 'Incomplete confirmation claims.');
  }

  const expMs = Date.parse(claims.expiresAtIso);
  if (Number.isNaN(expMs) || Date.now() >= expMs) {
    throw new CommerceError(
      'CONFIRMATION_EXPIRED',
      'Confirmation ID has expired. Please preview your order again.'
    );
  }

  return claims;
}
