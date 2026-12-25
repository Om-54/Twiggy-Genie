import type { OrderStatus } from '@/lib/database/types';

export const SIMULATED_STAGE_ORDER: ReadonlyArray<Exclude<OrderStatus, 'CANCELLED'>> = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export const CANCELLABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PLACED',
  'ACCEPTED',
]);

// Elapsed-time thresholds (seconds from placed_at) for deployment-safe simulation.
// Keeps freshly placed orders in PLACED/ACCEPTED for 60s so automated tests can
// reliably exercise both track_order and cancel_order before PREPARING begins.
export const STAGE_OFFSET_SECONDS: Record<Exclude<OrderStatus, 'CANCELLED'>, number> = {
  PLACED: 0,
  ACCEPTED: 30,
  PREPARING: 60,
  OUT_FOR_DELIVERY: 120,
  DELIVERED: 240,
};

export function stageRank(status: OrderStatus): number {
  if (status === 'CANCELLED') return -1;
  return SIMULATED_STAGE_ORDER.indexOf(status);
}

export function computeEffectiveOrderStatus(params: {
  persistedStatus: OrderStatus;
  manualStageOverride: OrderStatus | null;
  placedAtIso: string;
  nowMs?: number;
}): OrderStatus {
  if (
    params.persistedStatus === 'CANCELLED' ||
    params.manualStageOverride === 'CANCELLED'
  ) {
    return 'CANCELLED';
  }

  const nowMs = params.nowMs ?? Date.now();
  const placedMs = new Date(params.placedAtIso).getTime();
  const elapsedSeconds = Number.isNaN(placedMs) ? 0 : Math.max(0, (nowMs - placedMs) / 1000);

  let timeStage: Exclude<OrderStatus, 'CANCELLED'> = 'PLACED';
  if (elapsedSeconds >= STAGE_OFFSET_SECONDS.DELIVERED) {
    timeStage = 'DELIVERED';
  } else if (elapsedSeconds >= STAGE_OFFSET_SECONDS.OUT_FOR_DELIVERY) {
    timeStage = 'OUT_FOR_DELIVERY';
  } else if (elapsedSeconds >= STAGE_OFFSET_SECONDS.PREPARING) {
    timeStage = 'PREPARING';
  } else if (elapsedSeconds >= STAGE_OFFSET_SECONDS.ACCEPTED) {
    timeStage = 'ACCEPTED';
  }

  const overrideStage = params.manualStageOverride;

  const candidates: OrderStatus[] = [params.persistedStatus, timeStage];
  if (overrideStage) candidates.push(overrideStage);

  let best: OrderStatus = 'PLACED';
  for (const candidate of candidates) {
    if (stageRank(candidate) > stageRank(best)) {
      best = candidate;
    }
  }
  return best;
}

export function isOrderCancellable(status: OrderStatus): boolean {
  return CANCELLABLE_ORDER_STATUSES.has(status);
}

export function nextDemoStage(currentStatus: OrderStatus): Exclude<OrderStatus, 'CANCELLED'> | null {
  if (currentStatus === 'CANCELLED' || currentStatus === 'DELIVERED') {
    return null;
  }
  const idx = SIMULATED_STAGE_ORDER.indexOf(currentStatus);
  if (idx < 0 || idx >= SIMULATED_STAGE_ORDER.length - 1) {
    return null;
  }
  return SIMULATED_STAGE_ORDER[idx + 1] ?? null;
}

export function buildMissingLifecycleMilestones(params: {
  placedAtIso: string;
  targetStatus: OrderStatus;
  existingStatuses: ReadonlySet<OrderStatus>;
}): Array<{ status: OrderStatus; note: string; occurred_at: string }> {
  if (params.targetStatus === 'CANCELLED') {
    return [];
  }
  const placedMs = new Date(params.placedAtIso).getTime();
  const baseMs = Number.isNaN(placedMs) ? Date.now() : placedMs;
  const targetRank = stageRank(params.targetStatus);

  const notes: Record<Exclude<OrderStatus, 'CANCELLED'>, string> = {
    PLACED: 'Simulated order placed after Safety Passport verification.',
    ACCEPTED: 'Kitchen accepted your simulated order.',
    PREPARING: 'Kitchen started preparing your dishes.',
    OUT_FOR_DELIVERY: 'Simulated rider picked up your order and is en route.',
    DELIVERED: 'Simulated order delivered.',
  };

  const results: Array<{ status: OrderStatus; note: string; occurred_at: string }> = [];
  for (let i = 0; i <= targetRank; i += 1) {
    const st = SIMULATED_STAGE_ORDER[i];
    if (!st || params.existingStatuses.has(st)) continue;
    const offsetSec = STAGE_OFFSET_SECONDS[st];
    const occurredMs = Math.min(Date.now(), baseMs + offsetSec * 1000);
    results.push({
      status: st,
      note: notes[st],
      occurred_at: new Date(occurredMs).toISOString(),
    });
  }
  return results;
}
