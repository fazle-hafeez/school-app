import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

export default function ScreenHeader({ title }) {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3">
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} className="h-12 w-12 items-center justify-center rounded-2xl bg-white/10 active:opacity-70">
        <Text className="text-2xl text-white">←</Text>
      </Pressable>
      <Text numberOfLines={1} className="flex-1 text-center text-xl font-extrabold text-white">{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Help" onPress={() => {
        // TODO: help modal
      }} className="h-12 w-12 items-center justify-center rounded-2xl bg-lime active:opacity-70">
        <Text className="text-xl font-extrabold text-brand">?</Text>
      </Pressable>
    </View>
  );
}