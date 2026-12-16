import { type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './text';

export interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: 'primary' | 'secondary' | 'success' | 'ghost' | 'danger';
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly icon?: ReactNode;
  readonly accessibilityLabel?: string;
}

const base = 'min-h-[48px] flex-row items-center justify-center rounded-md px-4';

const variants = {
  primary: 'bg-primary',
  secondary: 'bg-surface-raised border border-border',
  success: 'bg-success',
  ghost: 'bg-transparent',
  danger: 'bg-danger',
} as const;

const labelTone = {
  primary: 'text-primary-contrast',
  secondary: 'text-content',
  success: 'text-primary-contrast',
  ghost: 'text-content',
  danger: 'text-primary-contrast',
} as const;

/**
 * Primary action button. 48dp minimum height (docs/UI_UX.md §7),
 * built-in disabled/loading handling so callers cannot double-submit.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  icon,
  accessibilityLabel,
}: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      className={`${base} ${variants[variant]} ${isDisabled ? 'opacity-50' : 'active:opacity-80'}`}>
      {icon ? <View className="mr-2">{icon}</View> : null}
      <Text variant="label" className={`font-semibold ${labelTone[variant]}`}>
        {loading ? '...' : label}
      </Text>
    </Pressable>
  );
}
