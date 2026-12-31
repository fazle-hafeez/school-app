import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

// dot: status ka rang (optional)
export default function Avatar({ name = '?', uri, size = 56, dot }) {
    const [failed, setFailed] = useState(null); // jo url load na hua
    const inner = size - 10;
    const c = size / 2;
    const dotSize = Math.round(size * 0.24);

    return (
        <View style={{ width: size, height: size }} className="items-center justify-center">
            <Svg width={size} height={size} style={{ position: 'absolute' }}>
                <Defs>
                    <LinearGradient id="avatarRing" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#FFC83D" />
                        <Stop offset="0.5" stopColor="#EC4899" />
                        <Stop offset="1" stopColor="#0A6CFF" />
                    </LinearGradient>
                </Defs>
                <Circle cx={c} cy={c} r={c - 1.5} stroke="url(#avatarRing)" strokeWidth={3} fill="#fff" />
            </Svg>
            <View style={{ width: inner, height: inner, borderRadius: inner / 2 }} className="items-center justify-center overflow-hidden bg-[#0A6CFF]">
                {uri && failed !== uri ? (
                    <Image source={{ uri }} onError={() => setFailed(uri)} resizeMode="cover" style={{ width: inner, height: inner }} />
                ) : (
                    <Text className="font-extrabold text-white" style={{ fontSize: size * 0.34 }}>{name.trim().charAt(0).toUpperCase()}</Text>
                )}
            </View>
            {dot ? <View className="absolute bottom-0 right-0 border-2 border-white" style={{ width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: dot }} /> : null}
        </View>
    );
}