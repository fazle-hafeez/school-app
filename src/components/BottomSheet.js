import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const KEYBOARD_SHEET = 0.75; // share of the space above the keyboard

export default function BottomSheet({ visible, onClose, children }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [keyboard, setKeyboard] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      setKeyboard(e.endCoordinates.height + (ios ? 0 : insets.bottom));
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [insets.bottom]);

  useEffect(() => {
    if (visible && !mounted) return setMounted(true);
    if (!visible) Keyboard.dismiss();
    Animated.timing(progress, { toValue: visible ? 1 : 0, duration: 260, useNativeDriver: true }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, mounted]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });
  const maxHeight = keyboard ? (height - keyboard) * KEYBOARD_SHEET : height * 0.8;

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)', opacity: progress }]} />
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: keyboard }}>
        <Pressable style={{ flex: 1 }} accessibilityLabel="Close" onPress={onClose} />
        <Animated.View style={{ maxHeight, transform: [{ translateY }] }}>
          <ScrollView
            className="grow-0 rounded-t-[32px] bg-page"
            contentContainerClassName={`gap-3 px-6 pt-6 ${keyboard ? 'pb-4' : 'pb-12'}`}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}