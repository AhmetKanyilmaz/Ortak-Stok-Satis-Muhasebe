import { type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { type SyncOutboxRecord } from '@/features/sync/domain/outbox';
import {
  type SyncTransport,
  type SyncTransportResult,
} from '@/features/sync/domain/sync-engine';

const rpcResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('applied'),
    operation_id: z.string(),
  }),
  z.object({
    status: z.literal('already_processed'),
    operation_id: z.string(),
  }),
  z.object({
    status: z.literal('conflict'),
    code: z.string(),
    message: z.string(),
  }),
]);

export class SupabaseSyncTransport implements SyncTransport {
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  async pushOperation(record: SyncOutboxRecord): Promise<SyncTransportResult> {
    let parsedPayload: Record<string, unknown>;
    try {
      parsedPayload = JSON.parse(record.payloadJson) as Record<string, unknown>;
    } catch {
      return {
        kind: 'conflict',
        code: 'INVALID_JSON',
        message: 'Yerel işlem yükü geçerli JSON değil.',
      };
    }

    const { data, error } = await this.client.rpc('apply_sync_operation', {
      p_operation_id: record.operationId,
      p_organization_id: record.organizationId,
      p_operation_type: record.operationType,
      p_payload: parsedPayload,
    });

    if (error) {
      const code = error.code ?? '';
      const msg = error.message || 'Senkronizasyon RPC hatası.';
      if (
        code === '42501' ||
        code.startsWith('22') ||
        code.startsWith('23') ||
        msg.includes('FORBIDDEN')
      ) {
        return {
          kind: 'conflict',
          code: code || 'FORBIDDEN',
          message: msg,
        };
      }
      return {
        kind: 'transient_error',
        message: msg,
      };
    }

    const parsed = rpcResponseSchema.safeParse(data);
    if (!parsed.success) {
      return {
        kind: 'transient_error',
        message: 'Sunucudan beklenmeyen senkronizasyon yanıtı alındı.',
      };
    }

    if (parsed.data.status === 'applied') {
      return { kind: 'applied' };
    }
    if (parsed.data.status === 'already_processed') {
      return { kind: 'already_processed' };
    }
    return {
      kind: 'conflict',
      code: parsed.data.code,
      message: parsed.data.message,
    };
  }
}
