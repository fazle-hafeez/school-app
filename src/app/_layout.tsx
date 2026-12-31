import { Stack } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import '../global.css';
import { usePresenceTracker } from '../lib/presence';

const BG = '#0F3D99';

SystemUI.setBackgroundColorAsync(BG);

export default function RootLayout() {
  usePresenceTracker();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: BG },
      }}
    />
  );
}