import { useRef, useState } from 'react';
import { Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const COLORS = { present: 'bg-lime', absent: 'bg-red-200', leave: 'bg-peach' };
const MENU_WIDTH = 200;
const MENU_HEIGHT = 172;

export default function StatusPicker({ label, status, onSelect }) {
    const badge = useRef(null);
    const screen = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [menu, setMenu] = useState(null);

    function openMenu() {
        badge.current.measureInWindow((x, y, w, h) => {
            const badgeY = y + insets.top;
            const above = badgeY + h + MENU_HEIGHT + 40 > screen.height;
            setMenu({
                above,
                top: above ? badgeY - MENU_HEIGHT - 8 : badgeY + h + 8,
                right: Math.max(12, screen.width - x - w),
                pointer: w / 2 - 6,
            });
        });
    }

    const arrow = menu && (
        <View
            style={{ alignSelf: 'flex-end', marginRight: menu.pointer, marginVertical: -6, width: 12, height: 12, backgroundColor: '#fff', transform: [{ rotate: '45deg' }] }}
        />
    );

    return (
        <View className="flex-row items-center gap-3 rounded-3xl bg-white p-4">
            <Text className="flex-1 text-base font-bold text-brand">{label}</Text>

            <View ref={badge} collapsable={false}>
                <Pressable accessibilityRole="button" onPress={openMenu} className={`min-h-[44px] justify-center rounded-full px-4 ${COLORS[status]}`}>
                    <Text className="font-bold capitalize text-brand">{status} ▾</Text>
                </Pressable>
            </View>

            <Modal visible={menu !== null} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setMenu(null)}>
                <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' }} onPress={() => setMenu(null)}>
                    {menu && (
                        <View style={{ position: 'absolute', top: menu.top, right: menu.right, width: MENU_WIDTH }}>
                            {!menu.above && arrow}
                            <View className="rounded-3xl bg-white p-2">
                                {Object.keys(COLORS).map((option) => (
                                    <Pressable
                                        key={option}
                                        accessibilityRole="radio"
                                        accessibilityState={{ checked: status === option }}
                                        onPress={() => {
                                            onSelect(option);
                                            setMenu(null);
                                        }}
                                        className="h-[52px] flex-row items-center gap-3 px-3"
                                    >
                                        <View className="h-5 w-5 items-center justify-center rounded-full border-2 border-brand">
                                            {status === option && <View className="h-2.5 w-2.5 rounded-full bg-brand" />}
                                        </View>
                                        <Text className="text-base font-semibold capitalize text-brand">{option}</Text>
                                    </Pressable>
                                ))}
                            </View>
                            {menu.above && arrow}
                        </View>
                    )}
                </Pressable>
            </Modal>
        </View>
    );
}