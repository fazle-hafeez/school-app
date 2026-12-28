import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import Toast from '../../components/Toast';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

function Field({ label, icon, secure, error, onBlur, ...props }) {
    const [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(true);

    return (
        <View className="gap-2">
            <Text className="font-bold text-brand">{label}</Text>
            <View
                className={`flex-row items-center rounded-2xl border-2 bg-white px-4 ${
                    error ? 'border-red-500' : focused ? 'border-blue-500' : 'border-transparent'
                }`}>
                <Ionicons name={icon} size={20} color={error ? '#ef4444' : focused ? '#3b82f6' : '#9ca3af'} />
                <TextInput
                    className="flex-1 px-3 py-4 text-brand"
                    placeholderTextColor="#9ca3af"
                    secureTextEntry={secure && hidden}
                    autoCapitalize="none"
                    autoCorrect={false}
                    onFocus={() => setFocused(true)}
                    onBlur={() => {
                        setFocused(false);
                        onBlur?.();
                    }}
                    {...props}
                />
                {secure && (
                    <Pressable
                        onPress={() => setHidden((value) => !value)}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
                        <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={22} color="#6b7280" />
                    </Pressable>
                )}
            </View>
            {!!error && <Text className="text-sm text-red-600">{error}</Text>}
        </View>
    );
}

export default function CreateStudent() {
    const { studentId, name } = useLocalSearchParams();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [parentPhone, setParentPhone] = useState('');
    const [parentEmail, setParentEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState(null);
    const [emailError, setEmailError] = useState('');
    const created = useRef(false);

    const showError = (message) => setToast({ type: 'error', message });

    const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

    function changeEmail(value) {
        setEmail(value);
        if (!value.trim() || isValidEmail(value)) setEmailError('');
    }

    function checkEmail() {
        const valid = isValidEmail(email);
        setEmailError(valid ? '' : 'Enter a valid email, like name@example.com');
        return valid;
    }

    async function create() {
        Keyboard.dismiss();
        if (!checkEmail()) return;
        if (password.length < 6) {
            return showError('Password must be at least 6 characters');
        }
        const phone = parentPhone.replace(/[\s-]/g, '');
        if (!/^\+[1-9]\d{6,14}$/.test(phone)) {
            return showError('Enter the phone number with country code, like +14155550123');
        }
        if (parentEmail.trim() && !isValidEmail(parentEmail)) {
            return showError('Parent email is not valid');
        }
        // Offline ho to server ko kuch nahi bhejna
        if (await isOffline()) return showError('Internet connection required.');
        setBusy(true);
        try {
            // Parent ka rabta pehle save, taake absent hone par message bhej sakein
            const saved = await supabase.from('students')
                .update({ parent_phone: phone, parent_email: parentEmail.trim() || null })
                .eq('id', studentId).select('id').single();
            if (saved.error) throw saved.error;

            const { data, error } = await supabase.functions.invoke('create-student', {
                body: { studentId, email: email.trim(), password },
            });
            // Edge function ka asal error message response body mein hota hai
            const details = await error?.context?.json?.().catch(() => null);
            const message = details?.error || error?.message || data?.error;
            if (message) {
                setBusy(false);
                return showError(message);
            }
            created.current = true; // button disabled hi rahega
            setToast({ type: 'success', message: 'Student account created' });
        } catch (e) {
            setBusy(false);
            showError(e.message || 'Could not create the account. Try again.');
        }
    }

    function hideToast() {
        setToast(null);
        if (created.current) router.back();
    }

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
            <ScreenHeader title="Create account" />
            <ScrollView className="flex-1 rounded-t-[32px] bg-page" contentContainerClassName="gap-4 p-5 pb-10" keyboardShouldPersistTaps="handled">
                <Text className="text-lg font-extrabold text-brand">{name}</Text>
                <Field label="Email" icon="mail-outline" placeholder="student@example.com"
                    value={email} onChangeText={changeEmail} keyboardType="email-address"
                    error={emailError} onBlur={() => email && checkEmail()} />
                <Field label="Password" icon="lock-closed-outline" placeholder="At least 6 characters"
                    value={password} onChangeText={setPassword} secure />
                <Field label="Parent phone (with country code)" icon="call-outline" placeholder="+ country code and number"
                    value={parentPhone} onChangeText={setParentPhone} keyboardType="phone-pad" />
                <Field label="Parent email (optional)" icon="mail-outline" placeholder="parent@example.com"
                    value={parentEmail} onChangeText={setParentEmail} keyboardType="email-address" />
                <Pressable onPress={create} disabled={busy}
                    className={`mt-2 items-center rounded-2xl bg-lime p-4 active:opacity-70 ${busy ? 'opacity-60' : ''}`}>
                    <Text className="font-extrabold text-brand">{busy ? 'Creating…' : 'Create account'}</Text>
                </Pressable>
            </ScrollView>
            <Toast toast={toast} onHide={hideToast} />
        </SafeAreaView>
    );
}