import { Tabs } from 'expo-router';
import { BarChart3, MoreHorizontal, Package, Plus } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/shared/ui/text';

const ACTIVE = '#146CDC';
const INACTIVE = '#8A8F98';

/**
 * Bottom navigation (docs/UI_UX.md §3):
 * Dashboard · Products/Stock · [Quick Sale] · Reports · More.
 * The centre tab is a raised primary action so checkout is one tap from anywhere.
 */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(0, insets.bottom);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
        tabBarStyle: {
          height: 64 + bottomInset,
          paddingBottom: Math.max(8, bottomInset),
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 11 },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Panel',
          tabBarIcon: ({ color }) => <BarChart3 size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Ürünler',
          tabBarIcon: ({ color }) => <Package size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="sale"
        options={{
          title: 'Satış',
          tabBarButton: ({ onPress, accessibilityState }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hızlı satış"
              accessibilityState={accessibilityState}
              onPress={onPress}
              className="flex-1 items-center justify-center">
              <View className="-mt-6 h-14 w-14 items-center justify-center rounded-full bg-primary shadow-lg">
                <Plus size={26} color="#FFFFFF" />
              </View>
              <Text variant="caption" className="mt-1 text-primary">
                Satış
              </Text>
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Raporlar',
          tabBarIcon: ({ color }) => <BarChart3 size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'Diğer',
          tabBarIcon: ({ color }) => <MoreHorizontal size={22} color={color} />,
        }}
      />
    </Tabs>
  );
}
