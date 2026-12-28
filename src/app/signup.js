import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { AuthLayout, Button, Field } from '../components/AuthUI';
import Toast from '../components/Toast';
import { friendlyError } from '../lib/errors';
import { isOffline } from '../lib/network';
import { supabase } from '../lib/supabase';

const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

export default function Signup() {
  const [form, setForm] = useState({ school: '', name: '', phone: '', city: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState(null);
  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };
  // Space, dash, bracket hata do; "0092" ko "+92" aur "+920300" ko "+92300" bana do
  const cleanPhone = form.phone.replace(/[\s\-()]/g, '').replace(/^00/, '+').replace(/^\+920/, '+92');

  const rules = {
    school: () => (form.school.trim() ? '' : 'School name is required'),
    name: () => (form.name.trim() ? '' : 'Your name is required'),
    phone: () => (/^\+[1-9]\d{9,14}$/.test(cleanPhone) ? '' : 'Enter your number starting with + and country code'),
    city: () => (form.city.trim() ? '' : 'City is required'),
    email: () => (isEmail(form.email) ? '' : 'Enter a valid email, e.g. name@school.com'),
    password: () => (form.password.length >= 6 ? '' : 'Password must be at least 6 characters'),
  };

  // Har field ke neeche apna error dikhata hai
  function validate(keys) {
    const found = Object.fromEntries(keys.map((key) => [key, rules[key]()]));
    setErrors((e) => ({ ...e, ...found }));
    return keys.every((key) => !found[key]);
  }

  async function register() {
    setMessage('');
    setLoading(true);
    try {
      // Offline mein koi request nahi
      if (await isOffline()) return setToast({ type: 'error', message: 'No internet connection. Please check your network and try again.' });
      // getSession aam tor par phone se parhta hai. Fields theek hon tabhi aage request jayegi
      const { data: { session: current } } = await supabase.auth.getSession();
      const needed = ['school', 'name', 'phone', 'city', ...(current ? [] : ['email', 'password'])];
      if (!validate(needed)) return;

      let session = current;
      if (!session) {
        const { data, error } = await supabase.auth.signUp({ email: form.email.trim(), password: form.password });
        if (error) throw error;
        session = data.session;
        if (!session) throw new Error('Confirm your email, then sign in.');
      }
      const { error } = await supabase.rpc('register_school', {
        school_name: form.school.trim(),
        principal_name: form.name.trim(),
        school_phone: cleanPhone,
        school_city: form.city.trim(),
      });
      if (error) throw error;
      router.replace('/');
    } catch (e) {
      setMessage(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthLayout title="Register school" subtitle="Create your principal account">
        <Field label="School name" placeholder="e.g. The City Public School" value={form.school}
          onChangeText={set('school')} error={errors.school} autoCapitalize="words" />
        <Field label="Your name" placeholder="e.g. Muhammad Mustafa" value={form.name}
          onChangeText={set('name')} error={errors.name} autoCapitalize="words" />
        <Field label="Phone number" placeholder="+ country code and number" value={form.phone}
          onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" />
        <Field label="City" placeholder="e.g. Islamabad" value={form.city}
          onChangeText={set('city')} error={errors.city} autoCapitalize="words" />
        <Field label="Email" placeholder="name@school.com" value={form.email}
          onChangeText={set('email')} onBlur={() => form.email && validate(['email'])} error={errors.email}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
        <Field label="Password" placeholder="At least 6 characters" value={form.password}
          onChangeText={set('password')} error={errors.password} secureTextEntry />
        {message ? <Text className="text-red-700">{message}</Text> : null}
        <Button title="Create account" loading={loading} onPress={register} />
        <Pressable accessibilityRole="link" onPress={() => router.replace('/login')} hitSlop={8} className="items-center py-2 active:opacity-70">
          <Text className="text-muted">
            Already have an account? <Text className="font-bold text-blue-600">Sign in</Text>
          </Text>
        </Pressable>
      </AuthLayout>
      <Toast toast={toast} onHide={() => setToast(null)} />
    </>
  );
}