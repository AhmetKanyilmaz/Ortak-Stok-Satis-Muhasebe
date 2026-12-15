export type MemberRole = 'owner' | 'manager' | 'cashier';

export type MemberStatus = 'active' | 'invited' | 'suspended';

export interface AuthenticatedUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
}

export interface OrganizationSummary {
  readonly id: string;
  readonly name: string;
  readonly taxOffice: string | null;
  readonly taxNumber: string | null;
  readonly currency: string;
  readonly timezone: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface OrganizationMembership {
  readonly id: string;
  readonly organizationId: string;
  readonly userId: string;
  readonly role: MemberRole;
  readonly status: MemberStatus;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly organization: OrganizationSummary;
}

export interface LocalSessionSnapshot {
  readonly userId: string;
  readonly userEmail: string | null;
  readonly activeOrganizationId: string | null;
  readonly activeRole: MemberRole | null;
  readonly deviceId: string;
  readonly memberships: readonly OrganizationMembership[];
}

export function formatRoleLabelTr(role: MemberRole): string {
  switch (role) {
    case 'owner':
      return 'İşletme Sahibi';
    case 'manager':
      return 'Yönetici';
    case 'cashier':
      return 'Kasiyer';
  }
}
