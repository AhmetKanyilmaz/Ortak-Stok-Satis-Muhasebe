import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useAuthSession } from '@/features/auth';
import {
  type SyncOutboxRecord,
  type SyncOutboxRepository,
  type SyncOutboxStatusCounts,
} from '@/features/sync/domain/outbox';
import { type SyncEngine } from '@/features/sync/domain/sync-engine';

export type SyncBannerState =
  | 'synced'
  | 'syncing'
  | 'pending_offline'
  | 'conflict_or_error';

export interface SyncContextValue {
  readonly bannerState: SyncBannerState;
  readonly isSyncing: boolean;
  readonly counts: SyncOutboxStatusCounts;
  readonly pendingTotal: number;
  readonly lastSyncedAt: number | null;
  readonly syncNow: () => Promise<void>;
  readonly refreshCounts: () => void;
  readonly retryOutboxRow: (id: string) => void;
  readonly listUnresolved: () => SyncOutboxRecord[];
}

const EMPTY_COUNTS: SyncOutboxStatusCounts = {
  pending: 0,
  processing: 0,
  synced: 0,
  failed: 0,
  dead_letter: 0,
};

const SyncContext = createContext<SyncContextValue | null>(null);

export interface SyncProviderProps {
  readonly syncEngine: SyncEngine;
  readonly outboxRepo: SyncOutboxRepository;
  readonly children: ReactNode;
}

export function SyncProvider({ syncEngine, outboxRepo, children }: SyncProviderProps) {
  const stage = useAuthSession((s) => s.stage);
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);

  const [isSyncing, setIsSyncing] = useState(false);
  const [counts, setCounts] = useState<SyncOutboxStatusCounts>(EMPTY_COUNTS);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const refreshCounts = useCallback(() => {
    if (!activeOrganizationId) {
      setCounts(EMPTY_COUNTS);
      return;
    }
    setCounts(outboxRepo.countByStatus(activeOrganizationId));
  }, [activeOrganizationId, outboxRepo]);

  const syncNow = useCallback(async () => {
    if (stage !== 'authenticated' || !activeOrganizationId) {
      refreshCounts();
      return;
    }
    setIsSyncing(true);
    try {
      const summary = await syncEngine.syncOrganization(activeOrganizationId);
      setCounts(summary.counts);
      if (summary.syncedCount > 0 || summary.failedCount + summary.deadLetterCount === 0) {
        setLastSyncedAt(Date.now());
      }
    } finally {
      setIsSyncing(false);
    }
  }, [activeOrganizationId, refreshCounts, stage, syncEngine]);

  useEffect(() => {
    let active = true;
    if (stage === 'authenticated' && activeOrganizationId) {
      void syncEngine.syncOrganization(activeOrganizationId).then((summary) => {
        if (!active) {
          return;
        }
        setCounts(summary.counts);
        if (summary.syncedCount > 0 || summary.failedCount + summary.deadLetterCount === 0) {
          setLastSyncedAt(Date.now());
        }
      });
    } else {
      void Promise.resolve().then(() => {
        if (active) {
          setCounts(EMPTY_COUNTS);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [activeOrganizationId, stage, syncEngine]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && stage === 'authenticated' && activeOrganizationId) {
        void syncNow();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [activeOrganizationId, stage, syncNow]);

  const retryOutboxRow = useCallback(
    (id: string) => {
      outboxRepo.retryRow(id);
      refreshCounts();
    },
    [outboxRepo, refreshCounts],
  );

  const listUnresolved = useCallback((): SyncOutboxRecord[] => {
    if (!activeOrganizationId) {
      return [];
    }
    return outboxRepo.listUnresolvedForOrganization(activeOrganizationId, 100);
  }, [activeOrganizationId, outboxRepo]);

  const pendingTotal =
    counts.pending + counts.processing + counts.failed + counts.dead_letter;

  const bannerState: SyncBannerState = isSyncing
    ? 'syncing'
    : counts.dead_letter > 0 || counts.failed > 0
      ? 'conflict_or_error'
      : pendingTotal > 0
        ? 'pending_offline'
        : 'synced';

  return (
    <SyncContext.Provider
      value={{
        bannerState,
        isSyncing,
        counts,
        pendingTotal,
        lastSyncedAt,
        syncNow,
        refreshCounts,
        retryOutboxRow,
        listUnresolved,
      }}>
      {children}
    </SyncContext.Provider>
  );
}

export function useSyncStatus(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSyncStatus must be used inside <SyncProvider>.');
  }
  return ctx;
}
