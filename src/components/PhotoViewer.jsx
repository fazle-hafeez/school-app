import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, Keyboard, Modal, PanResponder, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polyline, Text as SvgText } from 'react-native-svg';

const RED = '#E11D48';

function Tool({ icon, label, active, primary, onPress, disabled }) {
  const bg = primary ? '#16A34A' : active ? '#C6F135' : 'rgba(255,255,255,0.14)';
  const fg = primary ? '#FFFFFF' : active ? '#0B2E26' : '#FFFFFF';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label || icon}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={{
        height: 36,
        paddingHorizontal: label ? 12 : 9,
        borderRadius: 18,
        backgroundColor: bg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={17} color={fg} />
      {label ? (
        <Text style={{ color: fg, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      ) : null}
    </Pressable>
  );
}

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}

// onSave diya ho to photo par circle aur text lag sakta hai.
// Nishan photo ki chaurai = 1000 ke hisaab se save hote hain, is liye har phone par same dikhte hain.
export default function PhotoViewer({ uri, marks = [], onSave, onClose }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();

  const [area, setArea] = useState({ w: 0, h: 0 });
  const [ratio, setRatio] = useState(null); // height / width
  const [list, setList] = useState([]);
  const [mode, setMode] = useState('draw');
  const [at, setAt] = useState(null);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setRatio(null);
    setFailed(false);
    setList(marks);
    setMode('draw');
    setAt(null);
    setText('');
    if (uri) Image.getSize(uri, (w, h) => setRatio(h / w), () => setFailed(true));
  }, [uri]);

  if (!uri) return null;

  const width = ratio && area.w ? Math.min(area.w, area.h / ratio) : 0;
  const height = width * (ratio ?? 0);
  const scale = width / 1000;
  const fontPx = 38 * scale;

  const point = (e) => {
    const clamp = (v, max) => Math.max(0, Math.min(v, max));
    return [
      Math.round((clamp(e.nativeEvent.locationX, width) / width) * 1000),
      Math.round((clamp(e.nativeEvent.locationY, height) / width) * 1000),
    ];
  };

  function commitText() {
    if (at && text.trim()) {
      setList((old) => [...old, { type: 'text', ...at, text: text.trim() }]);
    }
    setAt(null);
    setText('');
  }

  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => !!onSave,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const [x, y] = point(e);
      if (mode === 'text') {
        if (at && text.trim()) {
          setList((old) => [...old, { type: 'text', ...at, text: text.trim() }]);
        }
        setText('');
        setAt({ x, y });
      } else {
        setList((old) => [...old, { type: 'line', points: [[x, y]] }]);
      }
    },
    onPanResponderMove: (e) => {
      if (mode !== 'draw') return;
      const p = point(e);
      setList((old) => [
        ...old.slice(0, -1),
        { ...old[old.length - 1], points: [...old[old.length - 1].points, p] },
      ]);
    },
  });

  function finishAndSave() {
    const final =
      at && text.trim() ? [...list, { type: 'text', ...at, text: text.trim() }] : list;
    onSave(final);
  }

  const rightSide = at && at.x > 500;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 10,
            paddingVertical: 8,
          }}
        >
          <Tool icon="close" onPress={onClose} />

          {onSave && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Tool
                icon="ellipse-outline"
                label="Circle"
                active={mode === 'draw'}
                onPress={() => { commitText(); setMode('draw'); Keyboard.dismiss(); }}
              />
              <Tool icon="text" label="Text" active={mode === 'text'} onPress={() => setMode('text')} />
              <Tool
                icon="arrow-undo"
                disabled={!list.length}
                onPress={() => setList((old) => old.slice(0, -1))}
              />
            </View>
          )}

          {onSave ? (
            <Tool icon="checkmark" label="Done" primary onPress={finishAndSave} />
          ) : (
            <View style={{ width: 36 }} />
          )}
        </View>

        {/* Photo area: keyboard ke upar poori jagah me photo fit hoti hai */}
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: Math.max(0, keyboard - insets.bottom),
          }}
          onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        >
          {failed && <Text className="text-white">Could not load this photo.</Text>}
          {!failed && !ratio && <Text className="text-white">Loading...</Text>}

          {ratio && width > 0 && (
            <View style={{ width, height }} {...pan.panHandlers}>
              <View pointerEvents="none">
                <Image source={{ uri }} style={{ width, height }} />
                <Svg
                  style={{ position: 'absolute' }}
                  width={width}
                  height={height}
                  viewBox={`0 0 1000 ${1000 * ratio}`}
                >
                  {list.map((m, i) =>
                    m.type === 'line' ? (
                      <Polyline
                        key={i}
                        points={m.points.map((p) => p.join(',')).join(' ')}
                        fill="none"
                        stroke={RED}
                        strokeWidth={6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <SvgText
                        key={i}
                        x={m.x}
                        y={m.y}
                        fill={RED}
                        fontSize={38}
                        fontWeight="bold"
                        textAnchor={m.x > 500 ? 'end' : 'start'}
                      >
                        {m.text}
                      </SvgText>
                    )
                  )}
                </Svg>
              </View>

              {/* Photo par seedha type karne wala box */}
              {onSave && mode === 'text' && at && (
                <TextInput
                  key={`${at.x}-${at.y}`}
                  autoFocus
                  value={text}
                  onChangeText={setText}
                  onSubmitEditing={() => { commitText(); Keyboard.dismiss(); }}
                  onBlur={commitText}
                  returnKeyType="done"
                  blurOnSubmit
                  maxLength={40}
                  placeholder="Type here"
                  placeholderTextColor="rgba(225,29,72,0.5)"
                  style={{
                    position: 'absolute',
                    top: at.y * scale - fontPx,
                    ...(rightSide
                      ? { right: Math.max(0, width - at.x * scale), textAlign: 'right' }
                      : { left: at.x * scale, textAlign: 'left' }),
                    minWidth: 60,
                    maxWidth: width,
                    padding: 0,
                    includeFontPadding: false,
                    color: RED,
                    fontSize: fontPx,
                    fontWeight: 'bold',
                    backgroundColor: 'rgba(255,255,255,0.35)',
                  }}
                />
              )}

              {onSave && mode === 'text' && !at && (
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', bottom: 8, left: 0, right: 0, alignItems: 'center' }}
                >
                  <Text
                    style={{
                      color: '#fff',
                      fontSize: 12,
                      backgroundColor: 'rgba(0,0,0,0.6)',
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 10,
                    }}
                  >
                    Tap on the photo where you want the text.
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}