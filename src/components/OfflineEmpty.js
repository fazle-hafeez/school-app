import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

export default function OfflineEmpty() {
  return (
    <View className="items-center px-6 py-16">
      <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/40">
        <Ionicons name="cloud-offline-outline" size={44} color="#0B2E26" />
      </View>
      <Text className="mt-5 text-xl font-extrabold text-brand">No internet connection</Text>
      <Text className="mt-2 text-center text-muted">Nothing is saved on this phone for this screen yet. Connect to the internet and open it again.</Text>
    </View>
  );
}