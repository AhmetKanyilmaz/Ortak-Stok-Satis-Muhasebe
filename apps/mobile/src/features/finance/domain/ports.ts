import { type MinorUnits } from '@/shared/domain/money';

import {
  type CustomerCollectionRecord,
  type CustomerLedgerEntry,
  type CustomerRecord,
  type CustomerWithBalance,
  type DashboardSnapshot,
  type FinanceEntryRecord,
  type FinanceEntryType,
  type FinancePaymentMethod,
  type ReportPeriod,
  type ReportsSnapshot,
} from './entities';

export interface SaveCustomerInput {
  readonly id?: string;
  readonly organizationId: string;
  readonly name: string;
  readonly phone?: string | null;
  readonly note?: string | null;
}

export interface RecordCustomerCollectionInput {
  readonly organizationId: string;
  readonly customerId: string;
  readonly saleId?: string | null;
  readonly amountMinor: MinorUnits;
  readonly method: FinancePaymentMethod;
  readonly note?: string | null;
  readonly collectedAt?: number;
  readonly createdBy?: string | null;
}

export interface RecordFinanceEntryInput {
  readonly organizationId: string;
  readonly entryType: FinanceEntryType;
  readonly category: string;
  readonly amountMinor: MinorUnits;
  readonly method: FinancePaymentMethod;
  readonly note?: string | null;
  readonly occurredAt?: number;
  readonly createdBy?: string | null;
}

export interface CustomerRepository {
  listCustomersWithBalances(
    organizationId: string,
    options?: { includeArchived?: boolean; search?: string },
  ): CustomerWithBalance[];
  getCustomerWithBalance(organizationId: string, customerId: string): CustomerWithBalance | null;
  listCustomerCollections(organizationId: string, customerId: string): CustomerCollectionRecord[];
  getCustomerLedger(organizationId: string, customerId: string): CustomerLedgerEntry[];
  saveCustomer(input: SaveCustomerInput): CustomerRecord;
  setCustomerArchived(organizationId: string, customerId: string, isArchived: boolean): void;
  recordCollection(input: RecordCustomerCollectionInput): CustomerCollectionRecord;
}

export interface FinanceRepository {
  recordEntry(input: RecordFinanceEntryInput): FinanceEntryRecord;
  listEntries(organizationId: string, limit?: number): FinanceEntryRecord[];
  getDashboardSnapshot(organizationId: string): DashboardSnapshot;
  getReportsSnapshot(organizationId: string, period: ReportPeriod): ReportsSnapshot;
}
