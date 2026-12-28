import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';

export default function ConfirmModal({ visible, title, message, confirmLabel = 'Confirm', icon = 'trash-outline', danger = true, hideCancel, loading, onCancel, onConfirm }) {
  const cancel = () => !loading && onCancel?.();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={cancel}>
      <View className="flex-1 items-center justify-center px-6" style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)' }}>
        <View accessibilityViewIsModal className="w-full max-w-sm items-center rounded-3xl bg-white p-6">
          <View className={`h-16 w-16 items-center justify-center rounded-full ${danger ? 'bg-red-100' : 'bg-lime'}`}>
            <Ionicons name={icon} size={30} color={danger ? '#B91C1C' : '#0B2E26'} />
          </View>
          <Text className="mt-4 text-center text-2xl font-extrabold text-brand">{title}</Text>
          <Text selectable className="mt-2 text-center text-lg">{message}</Text>

          <View className="mt-6 flex-row gap-3">
            {!hideCancel && (
              <Pressable accessibilityRole="button" disabled={loading} onPress={cancel} className="min-h-[52px] flex-1 items-center justify-center rounded-2xl bg-brand/10 active:opacity-60">
                <Text className="font-bold text-brand">Cancel</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" disabled={loading} onPress={onConfirm} className={`min-h-[52px] flex-1 items-center justify-center rounded-2xl active:opacity-80 ${danger ? 'bg-red-700' : 'bg-brand'}`}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text className="font-bold text-white">{confirmLabel}</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}