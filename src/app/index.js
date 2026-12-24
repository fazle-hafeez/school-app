import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { AuthLayout, Button, Field } from '../components/AuthUI';
import { getProfile, supabase } from '../lib/supabase';

const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [emailError, setEmailError] = useState('');
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState('');

    async function openHome() {
        const profile = await getProfile();
        if (profile) return router.replace(`/${profile.role}`);
        const { data } = await supabase.auth.getSession();
        if (data.session) router.replace('/signup');
    }

    useEffect(() => {
        openHome().catch((e) => setMessage(e.message)).finally(() => setLoading(false));
    }, []);

    function checkEmail() {
        const valid = isEmail(email);
        setEmailError(valid ? '' : 'Enter a valid email, e.g. name@school.com');
        return valid;
    }

    async function login() {
        setMessage('');
        if (!checkEmail()) return;
        setLoading(true);
        try {
            const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
            if (error) throw error;
            await openHome();
        } catch (e) {
            setMessage(e.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <AuthLayout title="Welcome back" subtitle="Sign in to your school">
            <Field
                label="Email"
                value={email}
                onChangeText={(text) => {
                    setEmail(text);
                    setEmailError('');
                }}
                onBlur={() => email && checkEmail()}
                error={emailError}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="name@school.com"
            />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="Your password" />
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
    );
}