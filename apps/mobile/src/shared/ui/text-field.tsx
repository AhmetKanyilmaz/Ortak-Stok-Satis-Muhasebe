import { TextInput, type TextInputProps, View } from 'react-native';

import { Text } from './text';

export interface TextFieldProps extends Omit<TextInputProps, 'onChangeText' | 'value'> {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly errorMessage?: string;
  readonly helperText?: string;
}

/**
 * Accessible form input using semantic NativeWind tokens only (docs/UI_UX.md §2, §7).
 * Minimum 48dp touch target, explicit label and actionable Turkish error message.
 */
export function TextField({
  label,
  value,
  onChangeText,
  errorMessage,
  helperText,
  editable = true,
  ...rest
}: TextFieldProps) {
  const hasError = Boolean(errorMessage);
  return (
    <View className="mb-4">
      <Text variant="label" className="mb-1">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        className={`min-h-[48px] rounded-md border bg-surface-raised px-3 py-3 text-body text-content placeholder:text-content-muted ${
          hasError ? 'border-danger' : 'border-border'
        } ${editable ? '' : 'opacity-60'}`}
        {...rest}
      />
      {hasError ? (
        <Text variant="caption" className="mt-1 text-danger">
          {errorMessage}
        </Text>
      ) : helperText ? (
        <Text variant="caption" muted className="mt-1">
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}
