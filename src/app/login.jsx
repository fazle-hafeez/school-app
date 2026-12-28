import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { AuthLayout, Button, Field } from '../components/AuthUI';
import Toast from '../components/Toast';
import { friendlyError } from '../lib/errors';
import { isOffline } from '../lib/network';
import { supabase } from '../lib/supabase';

const OFFLINE = 'No internet connection. Please check your network and try again.';
const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');
    const [toast, setToast] = useState(null);

    function checkEmail() {
        const valid = isEmail(email);
        setEmailError(valid ? '' : 'Enter a valid email, e.g. name@school.com');
        return valid;
    }

    async function login() {
        setMessage('');
        // Dono fields aik saath check hon
        const emailOk = checkEmail();
        setPasswordError(password ? '' : 'Enter your password');
        if (!emailOk || !password) return;
        setLoading(true);
        try {
            // Offline mein koi API call nahi
            if (await isOffline()) return setToast({ type: 'error', message: OFFLINE });

            const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
            if (error) throw error;
            router.replace('/'); // index.jsx sahi dashboard par bhejega
        } catch (e) {
            const text = friendlyError(e);
            // Internet ka masla toast mein, baqi errors form mein
            if (text === OFFLINE) setToast({ type: 'error', message: text });
            else setMessage(text);
        } finally {
            setLoading(false);
        }
    }

    return (
        <>
            <AuthLayout title="Welcome back" subtitle="Sign in to your school">
                <Field
                    label="Email"
                    value={email}
                    onChangeText={(text) => {
                        setEmail(text);
                        setEmailError('');
                        setMessage('');
                    }}
                    onBlur={() => email && checkEmail()}
                    error={emailError}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    placeholder="name@school.com"
                />
                <Field
                    label="Password"
                    value={password}
                    onChangeText={(text) => {
                        setPassword(text);
                        setPasswordError('');
                        setMessage('');
                    }}
                    error={passwordError}
                    secureTextEntry
                    placeholder="Your password"
                />
                {message ? <Text className="text-red-700">{message}</Text> : null}
                <Button title="Sign in" loading={loading} onPress={login} />
                <Link href="/signup" asChild>
                    <Pressable className="py-3 active:opacity-60">
                        <Text className="font-semibold text-gray-800">
                            Principal?{' '}
                            <Text className="font-semibold text-blue-600 underline">Register your school</Text>
                        </Text>
                    </Pressable>
                </Link>
            </AuthLayout>
            <Toast toast={toast} onHide={() => setToast(null)} />
        </>
    );
}