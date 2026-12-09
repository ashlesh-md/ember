import { LinearGradient } from 'expo-linear-gradient';
import { createContext, ReactNode, useContext } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Platform, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { haptics } from '../feedback/haptics';
import { motion } from '../theme/theme';

/** Tilt in -1..1 on each axis, shared with children so they can parallax at their own depth. */
interface TiltState {
  x: SharedValue<number>;
  y: SharedValue<number>;
}
const TiltContext = createContext<TiltState | null>(null);

/**
 * Parallax for a layer inside a <Tilt3D>. `depth` is how far the layer "floats"
 * above the card in pixels: higher layers slide further as the card tilts,
 * which is what sells the 3D effect.
 */
export function useTiltLayer(depth: number) {
  const tilt = useContext(TiltContext);
  return useAnimatedStyle(() => {
    if (!tilt) return {};
    return { transform: [{ translateX: tilt.x.value * depth }, { translateY: tilt.y.value * depth }] };
  });
}

interface Props {
  children: ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  /** Corner radius, so the glare is clipped to the card. */
  borderRadius: number;
  accessibilityLabel: string;
  accessibilityHint?: string;
}

/**
 * A pressable surface with physical depth: it tilts toward the finger (or the
 * mouse on web), sinks slightly when pressed, and a specular glare slides across it.
 * Runs entirely on the UI thread via Reanimated. Respects "Reduce Motion".
 */
export function Tilt3D({ children, onPress, style, borderRadius, accessibilityLabel, accessibilityHint }: Props) {
  const reduceMotion = useReducedMotion();
  const width = useSharedValue(1);
  const height = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const pressed = useSharedValue(0);
  const lit = useSharedValue(0);

  const onLayout = (e: LayoutChangeEvent) => {
    width.value = Math.max(1, e.nativeEvent.layout.width);
    height.value = Math.max(1, e.nativeEvent.layout.height);
  };

  const aim = (px: number, py: number) => {
    if (reduceMotion) return;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    x.value = withSpring(clamp((px / width.value) * 2 - 1), motion.spring);
    y.value = withSpring(clamp((py / height.value) * 2 - 1), motion.spring);
    lit.value = withSpring(1, motion.spring);
  };

  const rest = () => {
    x.value = withSpring(0, motion.springSoft);
    y.value = withSpring(0, motion.springSoft);
    lit.value = withSpring(0, motion.springSoft);
  };

  const onPressIn = (e: GestureResponderEvent) => {
    haptics.pressIn();
    pressed.value = withSpring(1, motion.spring);
    aim(e.nativeEvent.locationX, e.nativeEvent.locationY);
  };

  const onPressOut = () => {
    pressed.value = withSpring(0, motion.springSoft);
    rest();
  };

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: motion.perspective },
      // Finger on the right edge pushes that edge down/away, like pressing a real card.
      { rotateY: `${x.value * motion.tiltMax}deg` },
      { rotateX: `${-y.value * motion.tiltMax}deg` },
      { scale: 1 - pressed.value * 0.035 },
    ],
  }));

  const glareStyle = useAnimatedStyle(() => ({
    opacity: lit.value * 0.9,
    transform: [{ translateX: x.value * width.value * 0.45 }, { translateY: y.value * height.value * 0.45 }],
  }));

  const hoverProps =
    Platform.OS === 'web'
      ? {
          onPointerMove: (e: { nativeEvent: { offsetX?: number; offsetY?: number } }) =>
            aim(e.nativeEvent.offsetX ?? 0, e.nativeEvent.offsetY ?? 0),
          onPointerLeave: rest,
        }
      : {};

  return (
    <TiltContext.Provider value={{ x, y }}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
      >
        <Animated.View onLayout={onLayout} style={[style, { borderRadius }, cardStyle]} {...hoverProps}>
          {children}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
            <Animated.View style={[styles.glare, glareStyle]}>
              <LinearGradient
                colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </TiltContext.Provider>
  );
}

const styles = StyleSheet.create({
  glare: { position: 'absolute', top: '-50%', left: '-50%', width: '200%', height: '200%' },
});
