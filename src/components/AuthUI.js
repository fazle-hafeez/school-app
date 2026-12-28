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
                        <View className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-lime/20" />
                        <View className="absolute right-10 top-16 h-20 w-20 rounded-full bg-lime/30" />
                        <View className="h-14 w-14 items-center justify-center rounded-2xl bg-lime">
                            <Text className="text-2xl font-extrabold text-brand">S</Text>
                        </View>
                        <Text className="mt-6 text-4xl font-extrabold text-white">{title}</Text>
                        <Text className="mt-2 text-base text-soft">{subtitle}</Text>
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
            className="mt-2 min-h-[56px] items-center justify-center rounded-2xl bg-brand active:opacity-80"
        >
            {loading ? <ActivityIndicator color="#C8F560" /> : <Text className="text-base font-bold text-lime">{title}</Text>}
        </Pressable>
    );
}