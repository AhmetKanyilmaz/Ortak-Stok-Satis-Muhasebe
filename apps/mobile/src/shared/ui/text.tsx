import { Text as RNText, type TextProps } from 'react-native';

export type TextVariant = 'display' | 'heading' | 'body' | 'label' | 'caption';

const variantClass: Record<TextVariant, string> = {
  display: 'font-heading text-display font-bold',
  heading: 'font-heading text-heading font-bold',
  body: 'font-sans text-body',
  label: 'font-medium text-label',
  caption: 'font-sans text-caption',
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
  readonly mono?: boolean;
  readonly tone?: 'default' | 'danger' | 'success' | 'warning';
}

/** Themed text. All body copy goes through this so dark/light and scaling stay consistent. */
export function Text({
  variant = 'body',
  muted = false,
  mono = false,
  tone = 'default',
  className = '',
  style,
  ...rest
}: AppTextProps) {
  const color = muted ? 'text-content-muted' : toneClass[tone];
  const fontClass = mono ? 'font-mono' : '';
  const tabularStyle = mono ? [{ fontVariant: ['tabular-nums'] as ('tabular-nums')[] }, style] : style;
  return (
    <RNText
      {...rest}
      style={tabularStyle}
      className={`${variantClass[variant]} ${fontClass} ${color} ${className}`}
    />
  );
}
