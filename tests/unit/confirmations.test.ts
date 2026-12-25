import { describe, expect, it } from 'vitest';
import {
  hashConfirmationToken,
  HIGH_VALUE_THRESHOLD_RUPEES,
  mintConfirmationToken,
  verifyConfirmationTokenSignature,
} from '@/lib/commerce/confirmations';
import { CommerceError } from '@/lib/guardrails/errors';

describe('Cryptographic confirmation token minting & verification', () => {
  const baseInput = {
    userId: 'user-a-uuid',
    cartId: 'cart-1-uuid',
    restaurantId: 'R001',
    cartVersion: 2,
    cartHash: 'hash-cart-abc',
    preferencesHash: 'hash-pref-xyz',
    passportSignature: 'sig-pass-123',
    totalRupees: 572,
    stage: 1 as const,
  };

  it('mints a signed token and verifies its exact claims', () => {
    const { confirmationId, tokenHash, claims } = mintConfirmationToken(baseInput);
    expect(confirmationId.startsWith('tgconf_')).toBe(true);
    expect(tokenHash).toBe(hashConfirmationToken(confirmationId));
    expect(tokenHash).toHaveLength(64);

    const verified = verifyConfirmationTokenSignature(confirmationId);
    expect(verified.jti).toBe(claims.jti);
    expect(verified.userId).toBe('user-a-uuid');
    expect(verified.cartVersion).toBe(2);
    expect(verified.totalRupees).toBe(572);
    expect(HIGH_VALUE_THRESHOLD_RUPEES).toBe(2000);
  });

  it('rejects tampered confirmation tokens with INVALID_CONFIRMATION', () => {
    const { confirmationId } = mintConfirmationToken(baseInput);
    const tampered = confirmationId.slice(0, -4) + 'dead';

    expect(() => verifyConfirmationTokenSignature(tampered)).toThrow(CommerceError);
    try {
      verifyConfirmationTokenSignature(tampered);
    } catch (err) {
      expect((err as CommerceError).code).toBe('INVALID_CONFIRMATION');
    }
  });

  it('rejects malformed confirmation strings', () => {
    for (const bad of ['', 'invalid', 'tgconf_bad', 'tgconf_.abc']) {
      expect(() => verifyConfirmationTokenSignature(bad)).toThrow(CommerceError);
    }
  });

  it('rejects expired confirmation tokens with CONFIRMATION_EXPIRED', () => {
    const { confirmationId } = mintConfirmationToken({
      ...baseInput,
      ttlMs: -5_000,
    });

    try {
      verifyConfirmationTokenSignature(confirmationId);
      expect.fail('Expected expired token to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(CommerceError);
      expect((err as CommerceError).code).toBe('CONFIRMATION_EXPIRED');
    }
  });
});
