import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const tabs = [
  { label: 'Home', icon: 'home', path: '/principal' },
  { label: 'Students', icon: 'school', path: '/principal/classes' },
  { label: 'Teachers', icon: 'people', path: '/principal/teachers' },
  { label: 'Homework', icon: 'book', path: '/shared/homework' },
];

export default function BottomBar({ date }) {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [typing, setTyping] = useState(false);
  const principal = useRef(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // /shared pages teacher bhi kholta hai, is liye yaad rakhein ke user kahan se aaya
  const inPrincipal = pathname.startsWith('/principal');
  if (!pathname.startsWith('/shared')) principal.current = inPrincipal;
  if (!principal.current || typing) return null;

  const active = tabs.slice(1).find((t) => pathname.startsWith(t.path)) ?? tabs[0];

  function open(path) {
    if (path === pathname) return;
    if (path === '/principal') return router.dismissTo(path);

    // The class screen also needs the date selected on the dashboard
    const needsDate = path === '/principal/classes' || path === '/principal/teachers';
    const target = needsDate && date ? { pathname: path, params: { date } } : path;

    if (pathname === '/principal') return router.push(target);
    router.replace(target);
  }

  return (
    <View className="bg-[#F3F6FC] px-4 pt-2" style={{ paddingBottom: insets.bottom + 10 }}>
      <View
        className="flex-row rounded-full bg-white px-2 py-2"
        style={{ elevation: 16, shadowColor: '#0A1F4D', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } }}
      >
        {tabs.map((tab) => {
          const on = tab === active;
          return (
            <Pressable key={tab.label} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => open(tab.path)} className="flex-1 items-center active:opacity-60">
              <View style={{ borderRadius: 40 }} className={`px-3 py-1`}>
                <Ionicons name={tab.icon} size={25} color={on ? '#0A6CFF' : '#94A3B8'} />
              </View>
              <Text className={`text-[11px] font-semibold ${on ? 'text-[#0A6CFF]' : 'text-slate-400'}`}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}