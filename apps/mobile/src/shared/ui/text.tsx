import { Text as RNText, type TextProps } from 'react-native';

export type TextVariant = 'display' | 'heading' | 'body' | 'label' | 'caption';

const variantClass: Record<TextVariant, string> = {
  display: 'text-display font-semibold',
  heading: 'text-heading font-semibold',
  body: 'text-body',
  label: 'text-label',
  caption: 'text-caption',
};

const toneClass = {
  default: 'text-content',
  danger: 'text-danger',
  success: 'text-success',
  warning: 'text-warning',
} as const;

export interface AppTextProps extends TextProps {
  readonly variant?: TextVariant;
  readonly muted?: boolean;
  readonly tone?: 'default' | 'danger' | 'success' | 'warning';
}

/** Themed text. All body copy goes through this so dark/light and scaling stay consistent. */
export function Text({
  variant = 'body',
  muted = false,
  tone = 'default',
  className = '',
  ...rest
}: AppTextProps) {
  const color = muted ? 'text-content-muted' : toneClass[tone];
  return <RNText {...rest} className={`${variantClass[variant]} ${color} ${className}`} />;
}
