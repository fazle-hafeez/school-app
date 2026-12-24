import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';

export default function Skeleton({ rows = 4 }) {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View style={{ opacity }}>
      <View className="gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <View key={i} className="flex-row items-center gap-4 rounded-3xl bg-white p-4">
            <View className="h-12 w-12 rounded-2xl bg-brand/10" />
            <View className="h-4 w-1/2 rounded-full bg-brand/10" />
          </View>
        ))}
      </View>
    </Animated.View>
  );
}