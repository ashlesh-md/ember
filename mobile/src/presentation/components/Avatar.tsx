import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { withAlpha } from '../theme/theme';

interface Props {
  emoji: string;
  color: string;
  size?: number;
}

export const Avatar = memo(function Avatar({ emoji, color, size = 48 }: Props) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: withAlpha(color, 0.18),
          borderColor: withAlpha(color, 0.5),
        },
      ]}
    >
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
});
