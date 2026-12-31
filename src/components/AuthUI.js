import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function AuthLayout({ title, subtitle, children }) {
    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
            <KeyboardAvoidingView className="flex-1 bg-page" behavior="height">
                <ScrollView className="flex-1" contentContainerClassName="grow" keyboardShouldPersistTaps="handled"
                    bounces={false} overScrollMode="never">
                    <View className="overflow-hidden bg-brand px-6 pt-10 pb-10">
                        <View style={{ position: 'absolute', right: -64, top: -64, width: 208, height: 208, borderRadius: 104, borderWidth: 28, borderColor: '#2A63CC' }} />
                        <View style={{ position: 'absolute', right: 40, top: 96, width: 44, height: 44, borderRadius: 22, backgroundColor: '#4CC3FF' }} />
                        <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: '#4CC3FF', alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ fontSize: 24, fontWeight: '800', color: '#0F3D99' }}>S</Text>
                        </View>
                        <Text className="mt-6 text-3xl font-extrabold text-white">{title}</Text>
                        <Text style={{ marginTop: 8, fontSize: 16, color: '#C3D4F5' }}>{subtitle}</Text>
                    </View>
                    <View className="grow bg-brand">
                        <View className="grow gap-4 rounded-t-[36px] bg-page p-6 pb-12">{children}</View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

export function Field({ label, secureTextEntry, error, ...props }) {
    const [visible, setVisible] = useState(false);

    return (
        <View className="gap-1.5">
            <Text className="text-sm font-semibold text-brand">{label}</Text>
            <View className={`flex-row items-center rounded-2xl border bg-white ${error ? 'border-red-600' : 'border-brand/10'}`}>
                <TextInput
                    accessibilityLabel={label}
                    placeholderTextColor="#8A9B95"
                    className="flex-1 px-4 py-4 text-base text-brand"
                    secureTextEntry={secureTextEntry && !visible}
                    autoCapitalize={secureTextEntry ? 'none' : undefined}
                    {...props}
                />
                {secureTextEntry ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
                        onPress={() => setVisible(!visible)}
                        className="px-4 py-4">
                        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color="#4F625C" />
                    </Pressable>
                ) : null}
            </View>
            {error ? <Text className="text-xs text-red-700">{error}</Text> : null}
        </View>
    );
}

export function Button({ title, loading, onPress }) {
    return (
        <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={onPress}
            className="mt-2 min-h-[56px] items-center justify-center rounded-2xl bg-[#0F3D99] active-opacity-0"
        >
            {loading ? <ActivityIndicator color="#78a3f8a2" /> : <Text className="text-base font-bold text-white">{title}</Text>}
        </Pressable>
    );
}