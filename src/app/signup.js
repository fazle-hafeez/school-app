import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { AuthLayout, Button, Field } from '../components/AuthUI';
import { supabase } from '../lib/supabase';

const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

export default function Signup() {
  const [form, setForm] = useState({ school: '', name: '', email: '', password: '' });
  const [emailError, setEmailError] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  function checkEmail() {
    const valid = isEmail(form.email);
    setEmailError(valid ? '' : 'Enter a valid email, e.g. name@school.com');
    return valid;
  }

  async function register() {
    if (!form.school.trim() || !form.name.trim()) return setMessage('Enter the school name and your name.');
    setMessage('');
    setLoading(true);
    try {
      let { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        if (!checkEmail()) return;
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
      <Field label="School name" value={form.school} onChangeText={set('school')} autoCapitalize="words" />
      <Field label="Your name" value={form.name} onChangeText={set('name')} autoCapitalize="words" />
      <Field
        label="Email"
        value={form.email}
        onChangeText={(text) => {
          set('email')(text);
          setEmailError('');
        }}
        onBlur={() => form.email && checkEmail()}
        error={emailError}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="name@school.com"
      />
      <Field label="Password" value={form.password} onChangeText={set('password')} secureTextEntry placeholder="At least 6 characters" />
      {message ? <Text className="text-red-700">{message}</Text> : null}
      <Button title="Create account" loading={loading} onPress={register} />
    </AuthLayout>
  );
}