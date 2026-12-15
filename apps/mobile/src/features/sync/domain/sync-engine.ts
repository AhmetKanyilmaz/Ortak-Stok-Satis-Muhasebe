import {
  type SyncOutboxRecord,
  type SyncOutboxRepository,
  type SyncOutboxStatusCounts,
} from './outbox';

export type SyncTransportResult =
  | { readonly kind: 'applied' }
  | { readonly kind: 'already_processed' }
  | { readonly kind: 'conflict'; readonly code: string; readonly message: string }
  | { readonly kind: 'transient_error'; readonly message: string };

export interface SyncTransport {
  pushOperation(record: SyncOutboxRecord): Promise<SyncTransportResult>;
}

export interface SyncEngineOptions {
  readonly outboxRepo: SyncOutboxRepository;
  readonly transport: SyncTransport;
  readonly maxRetries?: number;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  readonly now?: () => number;
}

export interface SyncRunSummary {
  readonly recoveredCount: number;
  readonly processedCount: number;
  readonly syncedCount: number;
  readonly failedCount: number;
  readonly deadLetterCount: number;
  readonly counts: SyncOutboxStatusCounts;
}

export function computeExponentialBackoffMs(
  retryCount: number,
  baseMs = 2000,
  capMs = 300_000,
): number {
  const exponent = Math.max(0, Math.min(retryCount, 12));
  const raw = baseMs * Math.pow(2, exponent);
  return Math.min(capMs, raw);
}

/**
 * Offline-first Outbox Sync Engine (docs/SYNC_PROTOCOL.md):
 *  - Recovers stale `processing` rows to `pending` before each run (crash recovery).
 *  - Processes due rows in FIFO order (`created_at`).
 *  - Applies bounded exponential backoff on transient failures.
 *  - Escalates terminal conflicts (or retries > maxRetries) to `dead_letter` with `lastError`
 *    without ever silently deleting a completed sale.
 */
export class SyncEngine {
  private readonly outboxRepo: SyncOutboxRepository;
  private readonly transport: SyncTransport;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly now: () => number;
  private inFlightPromise: Promise<SyncRunSummary> | null = null;

  constructor(options: SyncEngineOptions) {
    this.outboxRepo = options.outboxRepo;
    this.transport = options.transport;
    this.maxRetries = options.maxRetries ?? 5;
    this.baseBackoffMs = options.baseBackoffMs ?? 2000;
    this.maxBackoffMs = options.maxBackoffMs ?? 300_000;
    this.now = options.now ?? Date.now;
  }

  async syncOrganization(organizationId: string): Promise<SyncRunSummary> {
    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    this.inFlightPromise = this.runSync(organizationId);
    try {
      return await this.inFlightPromise;
    } finally {
      this.inFlightPromise = null;
    }
  }

  private async runSync(organizationId: string): Promise<SyncRunSummary> {
    const startMs = this.now();
    const recoveredCount = this.outboxRepo.recoverStaleProcessing(organizationId, startMs);

    const dueRows = this.outboxRepo.listReadyForOrganization(organizationId, startMs, 50);

    let processedCount = 0;
    let syncedCount = 0;
    let failedCount = 0;
    let deadLetterCount = 0;

    for (const row of dueRows) {
      const stepNow = this.now();
      this.outboxRepo.markProcessing(row.id, stepNow);
      processedCount += 1;

      let result: SyncTransportResult;
      try {
        result = await this.transport.pushOperation(row);
      } catch (error) {
        result = {
          kind: 'transient_error',
          message: error instanceof Error ? error.message : 'Ağ hatası oluştu.',
        };
      }

      const finishNow = this.now();

      switch (result.kind) {
        case 'applied':
        case 'already_processed': {
          this.outboxRepo.markSynced(row.id, finishNow);
          syncedCount += 1;
          break;
        }
        case 'conflict': {
          this.outboxRepo.markDeadLetter(
            row.id,
            `[${result.code}] ${result.message}`,
            finishNow,
          );
          deadLetterCount += 1;
          break;
        }
        case 'transient_error': {
          const nextAttempt = row.retryCount + 1;
          if (nextAttempt >= this.maxRetries) {
            this.outboxRepo.markDeadLetter(
              row.id,
              `Maksimum deneme aşıldı (${nextAttempt}): ${result.message}`,
              finishNow,
            );
            deadLetterCount += 1;
          } else {
            const backoffMs = computeExponentialBackoffMs(
              row.retryCount,
              this.baseBackoffMs,
              this.maxBackoffMs,
            );
            this.outboxRepo.markFailed(
              row.id,
              result.message,
              finishNow + backoffMs,
              finishNow,
            );
            failedCount += 1;
          }
          break;
        }
      }
    }

    return {
      recoveredCount,
      processedCount,
      syncedCount,
      failedCount,
      deadLetterCount,
      counts: this.outboxRepo.countByStatus(organizationId),
    };
  }
}
