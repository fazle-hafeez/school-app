import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function HomeSkeleton() {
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
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View className="flex-1 bg-page">
        <View className="rounded-b-[32px] bg-brand px-5 pb-6 pt-4">
          <Animated.View style={{ opacity }}>
            <View className="h-4 w-32 rounded-full bg-white/20" />
            <View className="mt-3 h-7 w-3/4 rounded-full bg-white/20" />
            <View className="mt-3 h-3 w-24 rounded-full bg-white/20" />
            <View className="mt-5 h-44 rounded-3xl bg-white/15" />
            <View className="mt-3 flex-row gap-3">
              {[1, 2, 3].map((i) => (
                <View key={i} className="h-24 flex-1 rounded-2xl bg-white/10" />
              ))}
            </View>
          </Animated.View>
        </View>

        <Animated.View style={{ opacity }}>
          <View className="flex-row flex-wrap justify-between gap-y-3 p-5">
            {[1, 2, 3, 4].map((i) => (
              <View key={i} className="w-[48%] rounded-3xl bg-white p-4">
                <View className="h-12 w-12 rounded-2xl bg-brand/10" />
                <View className="mt-3 h-4 w-20 rounded-full bg-brand/10" />
                <View className="mt-2 h-3 w-24 rounded-full bg-brand/10" />
              </View>
            ))}
          </View>
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}