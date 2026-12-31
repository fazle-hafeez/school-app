import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

const APP_NAME = 'Class Bridge'; // yahan apni app ka naam likhein
const ORBIT = 116; // logo ke gird ghoomne wale icons ka radius
const BAR = 180;
const ICONS = ['book', 'pencil', 'checkmark-done', 'people'];

const COLORS = {
  primary: '#0F3D99', // main blue
  accent: '#4CC3FF', // golden yellow
  surface: '#1C51B8', // halka blue (icon bubbles)
  white: '#FFFFFF',
};

const timing = (value, duration, delay = 0, easing = Easing.out(Easing.cubic)) =>
  Animated.timing(value, { toValue: 1, duration, delay, easing, useNativeDriver: true });

// 0→1 value se "from→to" banata hai
const map = (value, from, to) => value.interpolate({ inputRange: [0, 1], outputRange: [from, to] });

export default function SchoolLoader() {
  const logo = useRef(new Animated.Value(0)).current;
  const icons = useRef(ICONS.map(() => new Animated.Value(0))).current;
  const letters = useRef([...APP_NAME].map(() => new Animated.Value(0))).current;
  const tagline = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const rings = useRef([new Animated.Value(0), new Animated.Value(0)]).current;

  useEffect(() => {
    const intro = Animated.parallel([
      Animated.spring(logo, { toValue: 1, friction: 5, tension: 60, useNativeDriver: true }),
      Animated.stagger(130, icons.map((v) => timing(v, 450, 0, Easing.out(Easing.back(2))))),
      Animated.sequence([Animated.delay(500), Animated.stagger(55, letters.map((v) => timing(v, 350)))]),
      timing(tagline, 500, 1300),
      timing(progress, 2400, 0, Easing.inOut(Easing.ease)),
    ]);
    const orbit = Animated.loop(timing(spin, 9000, 0, Easing.linear));
    const pulses = rings.map((ring, i) =>
      Animated.sequence([Animated.delay(i * 800), Animated.loop(timing(ring, 1600))]),
    );
    const all = [intro, orbit, ...pulses];
    all.forEach((a) => a.start());
    return () => all.forEach((a) => a.stop());
  }, [logo, icons, letters, tagline, progress, spin, rings]);

  const turn = map(spin, '0deg', '360deg');
  const counterTurn = map(spin, '0deg', '-360deg'); // icons seedhe rahein

  return (
    <View style={styles.screen} accessibilityLabel="Loading">
      <StatusBar style="light" />

      <View style={styles.stage}>
        {rings.map((ring, i) => (
          <Animated.View key={i} style={[styles.ring, { opacity: map(ring, 0.6, 0), transform: [{ scale: map(ring, 1, 2.3) }] }]} />
        ))}

        <Animated.View style={[StyleSheet.absoluteFill, styles.middle, { transform: [{ rotate: turn }] }]}>
          {ICONS.map((name, i) => {
            const angle = (i / ICONS.length) * 2 * Math.PI;
            return (
              <Animated.View
                key={name}
                style={[
                  styles.bubble,
                  {
                    opacity: icons[i],
                    transform: [
                      { translateX: map(icons[i], 0, Math.cos(angle) * ORBIT) },
                      { translateY: map(icons[i], 0, Math.sin(angle) * ORBIT) },
                      { rotate: counterTurn },
                    ],
                  },
                ]}
              >
                <Ionicons name={name} size={22} color={COLORS.white} />
              </Animated.View>
            );
          })}
        </Animated.View>

        <Animated.View style={[styles.logo, { transform: [{ scale: logo }, { rotate: map(logo, '-45deg', '0deg') }] }]}>
          <Ionicons name="school" size={60} color={COLORS.primary} />
        </Animated.View>
      </View>

      <View style={styles.nameRow}>
        {[...APP_NAME].map((char, i) => (
          <Animated.Text key={i} style={[styles.name, { opacity: letters[i], transform: [{ translateY: map(letters[i], 20, 0) }] }]}>
            {char === ' ' ? '\u00A0' : char}
          </Animated.Text>
        ))}
      </View>
      <Animated.Text style={[styles.tagline, { opacity: tagline }]}>Learn · Attend · Grow</Animated.Text>

      <View style={styles.track}>
        <Animated.View style={[styles.bar, { transform: [{ translateX: map(progress, -BAR, 0) }] }]} />
      </View>
      <Text style={styles.hint}>Loading...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  stage: { width: 280, height: 280, alignItems: 'center', justifyContent: 'center' },
  middle: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 112, height: 112, borderRadius: 56, borderWidth: 2, borderColor: COLORS.accent },
  bubble: { position: 'absolute', width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface },
  logo: { width: 112, height: 112, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.accent },
  nameRow: { flexDirection: 'row', marginTop: 20 },
  name: { fontSize: 32, fontWeight: '900', color: COLORS.white },
  tagline: { marginTop: 8, fontSize: 14, letterSpacing: 2, color: COLORS.accent },
  track: { marginTop: 48, width: BAR, height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)' },
  bar: { width: BAR, height: 5, borderRadius: 3, backgroundColor: COLORS.accent },
  hint: { marginTop: 12, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
});