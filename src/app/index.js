import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { AuthLayout, Button, Field } from '../components/AuthUI';
import { getProfile, supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  async function login() {
    setMessage('');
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
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@school.com" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="Your password" />
      {message ? <Text className="text-red-700">{message}</Text> : null}
      <Button title="Sign in" loading={loading} onPress={login} />
      <Link href="/signup" className="py-3 text-center font-semibold text-brand">Principal? Register your school</Link>
    </AuthLayout>
  );
}