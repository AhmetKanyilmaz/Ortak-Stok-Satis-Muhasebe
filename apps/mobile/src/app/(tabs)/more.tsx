import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { formatRoleLabelTr, useAuthSession } from '@/features/auth';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

const items = [
  { key: 'suppliers', label: 'Tedarikçiler', checkpoint: 'FT-05' },
  { key: 'customers', label: 'Müşteriler ve cariler', checkpoint: 'FT-07' },
  { key: 'finance', label: 'Finans ve kasa', checkpoint: 'FT-07' },
  { key: 'assistant', label: 'AI iş asistanı', checkpoint: 'FT-08' },
  { key: 'sync', label: 'Senkronizasyon', checkpoint: 'FT-06' },
  { key: 'settings', label: 'Ayarlar', checkpoint: 'FT-09' },
];

/** "More" hub: active business context, organization switcher, modules and sign-out. */
export default function MoreScreen() {
  const router = useRouter();
  const user = useAuthSession((s) => s.user);
  const activeOrganization = useAuthSession((s) => s.activeOrganization);
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const activeRole = useAuthSession((s) => s.activeRole);
  const memberships = useAuthSession((s) => s.memberships);
  const switchOrganization = useAuthSession((s) => s.switchOrganization);
  const signOut = useAuthSession((s) => s.signOut);
  const isSubmitting = useAuthSession((s) => s.isSubmitting);
  const errorMessage = useAuthSession((s) => s.errorMessage);

  return (
    <Screen title="Diğer" subtitle="İşletme, hesap ve tüm modüller">
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <Text variant="heading" className="mb-2">
        Aktif işletme
      </Text>
      <View className="mb-4 rounded-md border border-border bg-surface-raised p-4">
        <View className="flex-row items-center justify-between">
          <Text variant="heading">{activeOrganization?.name ?? 'İşletme seçilmedi'}</Text>
          {activeRole ? (
            <View className="rounded-sm bg-primary px-2 py-1">
              <Text variant="caption" className="font-semibold text-primary-contrast">
                {formatRoleLabelTr(activeRole)}
              </Text>
            </View>
          ) : null}
        </View>

        {activeOrganization ? (
          <View className="mt-2 gap-1">
            <Text variant="caption" muted>
              {`Para birimi: ${activeOrganization.currency} · Saat dilimi: ${activeOrganization.timezone}`}
            </Text>
            {activeOrganization.taxOffice || activeOrganization.taxNumber ? (
              <Text variant="caption" muted>
                {[
                  activeOrganization.taxOffice ? `VD: ${activeOrganization.taxOffice}` : null,
                  activeOrganization.taxNumber ? `VKN/TCKN: ${activeOrganization.taxNumber}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            ) : null}
          </View>
        ) : null}

        {user?.email ? (
          <Text variant="caption" muted className="mt-2">
            {`Oturum: ${user.email}`}
          </Text>
        ) : null}
      </View>

      {memberships.length > 1 ? (
        <View className="mb-4">
          <Text variant="heading" className="mb-2">
            İşletme değiştir
          </Text>
          <View className="rounded-md border border-border bg-surface-raised">
            {memberships.map((membership, index) => {
              const isSelected = membership.organizationId === activeOrganizationId;
              return (
                <Pressable
                  key={membership.organizationId}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => {
                    switchOrganization(membership.organizationId);
                  }}
                  className={`min-h-[48px] flex-row items-center justify-between px-4 py-3 ${
                    index > 0 ? 'border-t border-border' : ''
                  }`}>
                  <View>
                    <Text variant="body">{membership.organization.name}</Text>
                    <Text variant="caption" muted>
                      {formatRoleLabelTr(membership.role)}
                    </Text>
                  </View>
                  <Text variant="caption" className={isSelected ? 'font-semibold text-primary' : ''}>
                    {isSelected ? 'Aktif' : 'Seç'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View className="mb-6 gap-2">
        <Button
          label="Yeni İşletme Ekle"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/onboarding/create-business');
          }}
        />
        <Button
          label="Stok Hareketleri (Giriş / Çıkış / Sayım)"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/inventory/movements');
          }}
        />
        <Button
          label="Satış Geçmişi ve İade"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/sales/history');
          }}
        />
        <Button
          label="Tedarikçiler"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/suppliers');
          }}
        />
        <Button
          label="Satın Alma Siparişleri"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/suppliers/orders');
          }}
        />
        <Button
          label="Finans ve Kasa"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/finance');
          }}
        />
        <Button
          label="Müşteriler ve Veresiye"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/customers');
          }}
        />
        <Button
          label="AI İş Asistanı"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/ai');
          }}
        />
        <Button
          label="Senkronizasyon Kuyruğu"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            router.push('/sync');
          }}
        />
      </View>

      <Text variant="heading" className="mb-2">
        Modüller
      </Text>
      <View className="mb-6 rounded-md border border-border bg-surface-raised">
        {items.map((item, index) => (
          <View
            key={item.key}
            className={`flex-row items-center justify-between px-4 py-4 ${
              index > 0 ? 'border-t border-border' : ''
            }`}>
            <Text variant="body">{item.label}</Text>
            <Text variant="caption" muted>
              {item.checkpoint}
            </Text>
          </View>
        ))}
      </View>

      <Button
        label="Oturumu Kapat"
        variant="danger"
        loading={isSubmitting}
        onPress={() => {
          void signOut();
        }}
      />
    </Screen>
  );
}
