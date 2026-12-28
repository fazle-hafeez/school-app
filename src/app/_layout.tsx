import { Stack } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import '../global.css';

const BG = '#0B2E26'; // SchoolLoader wala background

SystemUI.setBackgroundColorAsync(BG);

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: BG },
      }}
    />
  );
}