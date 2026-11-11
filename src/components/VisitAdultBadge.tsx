import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { T } from '../ui/primitives';

/** Optional label, rendered only in the visit detail header. */
export function VisitAdultBadge({ visible }: { visible?: boolean }) {
  const { c } = useTheme();
  if (!visible) return null;
  return <View accessible accessibilityRole="text" accessibilityLabel="Incontro con etichetta più diciotto" style={{ minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerSoft, paddingHorizontal: 8, paddingVertical: 5 }}>
    <T v="caption" tone="danger" bold style={{ fontSize: 18, lineHeight: 24, fontWeight: '900', textAlign: 'center' }}>+18</T>
  </View>;
}
