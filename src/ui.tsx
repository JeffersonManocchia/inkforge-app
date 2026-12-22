/** 通用移动端 UI 原子：按钮、标签、输入框、分段切换。 */
import React from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { colors, radius, spacing } from './theme'

export function Btn({
  label,
  onPress,
  kind = 'default',
  disabled,
  small,
  style,
  accessibilityLabel,
}: {
  label: string
  onPress?: () => void
  kind?: 'default' | 'primary' | 'danger' | 'ghost'
  disabled?: boolean
  small?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const bg =
    kind === 'primary' ? colors.accent : kind === 'danger' ? colors.danger : kind === 'ghost' ? 'transparent' : colors.panel
  const fg = kind === 'primary' || kind === 'danger' ? colors.white : colors.text
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, borderColor: kind === 'ghost' ? 'transparent' : colors.border },
        kind !== 'ghost' && kind !== 'primary' && kind !== 'danger' && styles.btnDefault,
        disabled && { opacity: 0.45 },
        pressed && { opacity: 0.72 },
        style,
      ]}
    >
      <Text style={[styles.btnText, small && { fontSize: 12 }, { color: fg }]}>{label}</Text>
    </Pressable>
  )
}

export function Chip({
  label,
  active,
  onPress,
  tone = 'default',
  style,
  textStyle,
}: {
  label: string
  active?: boolean
  onPress?: () => void
  tone?: 'default' | 'accent' | 'dim'
  style?: StyleProp<ViewStyle>
  textStyle?: StyleProp<TextStyle>
}) {
  const activeBg = tone === 'accent' ? colors.accent : colors.accent
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        active ? { backgroundColor: activeBg, borderColor: activeBg } : null,
        pressed && { opacity: 0.75 },
        style,
      ]}
    >
      <Text
        style={[
          styles.chipText,
          active ? { color: colors.white } : tone === 'accent' ? { color: colors.accent } : null,
          textStyle,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  )
}

export function Field({
  label,
  value,
  onChangeText,
  onEndEditing,
  placeholder,
  multiline,
  keyboardType,
  editable = true,
  secureTextEntry,
  style,
  inputStyle,
  accessibilityLabel,
}: {
  label?: string
  value: string
  onChangeText: (v: string) => void
  onEndEditing?: () => void
  placeholder?: string
  multiline?: boolean
  keyboardType?: KeyboardTypeOptions
  editable?: boolean
  secureTextEntry?: boolean
  style?: StyleProp<ViewStyle>
  inputStyle?: StyleProp<TextStyle>
  accessibilityLabel?: string
}) {
  return (
    <View style={[{ marginBottom: spacing.sm }, style]}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onBlur={onEndEditing}
        placeholder={placeholder}
        placeholderTextColor="#a69d8e"
        multiline={multiline}
        keyboardType={keyboardType}
        editable={editable}
        secureTextEntry={secureTextEntry}
        autoCapitalize={secureTextEntry ? 'none' : undefined}
        autoCorrect={secureTextEntry ? false : undefined}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={accessibilityLabel}
        style={[styles.input, multiline && { minHeight: 84, paddingTop: 8 }, !editable && { opacity: 0.55 }, inputStyle]}
      />
    </View>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>
  value: T
  onChange: (v: T) => void
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, active && { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.segmentText, active && { color: colors.white, fontWeight: '600' }]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function EmptyHint({ children }: { children: React.ReactNode }) {
  return <Text style={styles.emptyHint}>{children}</Text>
}

const styles = StyleSheet.create({
  btn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSmall: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7 },
  btnDefault: { backgroundColor: colors.panel },
  btnText: { fontSize: 13, fontWeight: '500' },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.panel,
    marginRight: 6,
    marginBottom: 6,
  },
  chipText: { fontSize: 12, color: colors.text },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  fieldLabel: { fontSize: 12, color: colors.textDim, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.panel,
    color: colors.text,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.panel2,
    borderRadius: radius.md,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  segmentText: { fontSize: 13, color: colors.textDim },
  emptyHint: { color: colors.textDim, fontSize: 13, lineHeight: 20, paddingVertical: 8 },
})
