export type SyncOutboxStatus =
  | 'pending'
  | 'processing'
  | 'synced'
  | 'failed'
  | 'dead_letter';

export interface SyncOutboxRecord {
  readonly id: string;
  readonly operationId: string;
  readonly organizationId: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly operationType: string;
  readonly payloadJson: string;
  readonly status: SyncOutboxStatus;
  readonly retryCount: number;
  readonly nextRetryAt: number | null;
  readonly lastError: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface EnqueueSyncOutboxInput {
  readonly id?: string;
  readonly operationId: string;
  readonly organizationId: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly operationType: string;
  readonly payload: Record<string, unknown>;
  readonly nowMs?: number;
}

export interface SyncOutboxStatusCounts {
  readonly pending: number;
  readonly processing: number;
  readonly synced: number;
  readonly failed: number;
  readonly dead_letter: number;
}

export interface SyncOutboxRepository {
  enqueue(input: EnqueueSyncOutboxInput): SyncOutboxRecord;
  findByOperationId(operationId: string): SyncOutboxRecord | null;
  listReadyForOrganization(organizationId: string, nowMs: number, limit?: number): SyncOutboxRecord[];
  markProcessing(id: string, nowMs?: number): void;
  markSynced(id: string, nowMs?: number): void;
  markFailed(id: string, errorMessage: string, nextRetryAt: number, nowMs?: number): void;
  markDeadLetter(id: string, errorMessage: string, nowMs?: number): void;
  recoverStaleProcessing(organizationId: string, nowMs?: number): number;
  retryRow(id: string, nowMs?: number): void;
  listUnresolvedForOrganization(organizationId: string, limit?: number): SyncOutboxRecord[];
  countByStatus(organizationId: string): SyncOutboxStatusCounts;
}
