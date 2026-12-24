import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { AuthLayout, Button, Field } from '../components/AuthUI';
import { supabase } from '../lib/supabase';

export default function Signup() {
  const [form, setForm] = useState({ school: '', name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function register() {
    if (!form.school.trim() || !form.name.trim()) return setMessage('Enter the school name and your name.');
    setMessage('');
    setLoading(true);
    try {
      let { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        const { data, error } = await supabase.auth.signUp({ email: form.email.trim(), password: form.password });
        if (error) throw error;
        session = data.session;
        if (!session) throw new Error('Confirm your email, then sign in.');
      }
      const { error } = await supabase.rpc('register_school', {
        school_name: form.school.trim(),
        principal_name: form.name.trim(),
      });
      if (error) throw error;
      router.replace('/principal');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Register school" subtitle="Create your principal account">
      <Field label="School name" value={form.school} onChangeText={set('school')} />
      <Field label="Your name" value={form.name} onChangeText={set('name')} />
      <Field label="Email" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
      <Field label="Password" value={form.password} onChangeText={set('password')} secureTextEntry placeholder="At least 6 characters" />
      {message ? <Text className="text-red-700">{message}</Text> : null}
      <Button title="Create account" loading={loading} onPress={register} />
    </AuthLayout>
  );
}