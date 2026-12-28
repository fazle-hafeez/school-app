import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function Toast({ toast, onHide }) {
    const insets = useSafeAreaInsets();
    const slide = useRef(new Animated.Value(200)).current;

    useEffect(() => {
        if (!toast) return;
        slide.setValue(200);
        const animation = Animated.sequence([
            Animated.spring(slide, { toValue: 0, useNativeDriver: true }),
            Animated.delay(2000),
            Animated.timing(slide, { toValue: 200, duration: 250, useNativeDriver: true }),
        ]);
        animation.start(({ finished }) => finished && onHide());
        return () => animation.stop();
    }, [toast]);

    if (!toast) return null;
    const success = toast.type === 'success';

    return (
        <Animated.View
            accessibilityLiveRegion="polite"
            style={{
                position: 'absolute',
                left: 16,
                right: 16,
                bottom: insets.bottom + 16,
                transform: [{ translateY: slide }],
            }}>
            <View className={`flex-row items-center gap-3 rounded-2xl p-4 ${success ? 'bg-green-100' : 'bg-red-100'}`}>
                <Ionicons
                    name={success ? 'checkmark-circle' : 'alert-circle'}
                    size={24}
                    color={success ? '#15803d' : '#b91c1c'}
                />
                <Text className={`flex-1 font-bold ${success ? 'text-green-800' : 'text-red-800'}`}>
                    {toast.message}
                </Text>
            </View>
        </Animated.View>
    );
}