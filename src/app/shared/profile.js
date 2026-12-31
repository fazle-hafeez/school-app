// app/shared/profile.js
import { Ionicons } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/AuthUI';
import Toast from '../../components/Toast';
import { friendlyError } from '../../lib/errors';
import { supabase } from '../../lib/supabase';

const card = { shadowColor: '#0A1F4D', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 };

function Row({ icon, label, editable = true, ...input }) {
  return (
    <View className="flex-row items-center gap-3 border-b border-slate-100 py-3">
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-[#0F3D99]/10">
        <Ionicons name={icon} size={20} color="#0F3D99" />
      </View>
      <View className="flex-1">
        <Text className="text-xs text-slate-500">{label}</Text>
        <TextInput
          {...input}
          editable={editable}
          accessibilityLabel={label}
          placeholder={editable ? `Add ${label.toLowerCase()}` : ''}
          placeholderTextColor="#94A3B8"
          className="p-0 text-base font-semibold text-[#0A1F4D]"
        />
      </View>
      {editable && <Ionicons name="pencil" size={16} color="#94A3B8" />}
    </View>
  );
}

function Section({ title, children }) {
  return (
    <View className="rounded-3xl bg-white px-4 pb-1 pt-4" style={card}>
      <Text className="text-lg font-extrabold text-[#0A1F4D]">{title}</Text>
      {children}
    </View>
  );
}

function ProfileSkeleton() {
  const pulse = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const fade = (toValue) => Animated.timing(pulse, { toValue, duration: 700, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([fade(1), fade(0.4)]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View className="flex-1" accessibilityLabel="Loading profile">
      <Animated.View style={{ opacity: pulse }} className="items-center pb-14 pt-4">
        <View className="h-20 w-20 rounded-full bg-white/15" />
        <View className="mt-3 h-3 w-32 rounded-full bg-white/15" />
      </Animated.View>
      <View className="-mt-8 flex-1 gap-4 overflow-hidden rounded-t-[32px] bg-slate-100 px-4 pt-5">
        {[4, 3].map((rows) => (
          <View key={rows} className="rounded-3xl bg-white px-4 py-3">
            <Animated.View style={{ opacity: pulse }}>
              <View className="my-1 h-4 w-32 rounded-full bg-slate-200" />
              {Array.from({ length: rows }, (_, i) => (
                <View key={i} className="flex-row items-center gap-3 border-b border-slate-100 py-3">
                  <View className="h-10 w-10 rounded-xl bg-slate-100" />
                  <View className="flex-1 gap-2">
                    <View className="h-2.5 w-16 rounded-full bg-slate-100" />
                    <View className="h-3.5 w-40 rounded-full bg-slate-200" />
                  </View>
                </View>
              ))}
            </Animated.View>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function Profile() {
  const [form, setForm] = useState(null);
  const [newImage, setNewImage] = useState(null); // principal: school logo, teacher or student: own photo
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState('');

  const change = (key) => (value) => setForm((old) => ({ ...old, [key]: value }));

  async function load() {
    setLoadError('');
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const { data: me, error } = await supabase.from('profiles').select('full_name, phone, role, school_id, avatar_url').eq('id', auth.user.id).single();
      if (error) throw error;
      const { data: school, error: schoolError } = await supabase.from('schools').select('name, phone, address, logo_url').eq('id', me.school_id).single();
      if (schoolError) throw schoolError;
      setForm({
        id: auth.user.id,
        email: auth.user.email ?? '',
        oldEmail: auth.user.email ?? '',
        role: me.role,
        schoolId: me.school_id,
        fullName: me.full_name ?? '',
        phone: me.phone ?? '',
        avatar: me.avatar_url,
        schoolPhone: school.phone ?? '',
        schoolName: school.name ?? '',
        address: school.address ?? '',
        logo: school.logo_url,
      });
    } catch (e) {
      setLoadError(friendlyError(e));
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function pickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true });
    if (!result.canceled) setNewImage(result.assets[0]);
  }

  async function upload(bucket, folder) {
    if (!newImage.base64) throw new Error('Image could not be read');
    const path = `${folder}/${Date.now()}`;
    const { error } = await supabase.storage.from(bucket).upload(path, decode(newImage.base64), { contentType: newImage.mimeType ?? 'image/jpeg' });
    if (error) throw error;
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  async function save() {
    const isPrincipal = form.role === 'principal';
    // Teachers and students can change only their phone number and photo
    const email = isPrincipal ? form.email.trim().toLowerCase() : form.oldEmail;
    const emailChanged = isPrincipal && email !== form.oldEmail.toLowerCase();
    if (isPrincipal && (!form.fullName.trim() || !form.schoolName.trim())) {
      return setToast({ type: 'error', message: 'Name cannot be empty.' });
    }
    if (isPrincipal && !/^\S+@\S+\.\S+$/.test(email)) {
      return setToast({ type: 'error', message: 'Please enter a valid email.' });
    }
    setSaving(true);
    try {
      const values = { phone: form.phone.trim() };
      if (isPrincipal) values.full_name = form.fullName.trim();
      if (!isPrincipal && newImage) values.avatar_url = await upload('avatars', form.id);
      // .select().single(): raises an error if there is no permission
      const me = await supabase.from('profiles').update(values).eq('id', form.id).select('id').single();
      if (me.error) throw me.error;

      if (isPrincipal) {
        const logo = newImage ? await upload('school-logos', form.schoolId) : form.logo;
        const school = await supabase
          .from('schools')
          .update({ name: form.schoolName.trim(), phone: form.schoolPhone.trim(), address: form.address.trim(), logo_url: logo })
          .eq('id', form.schoolId)
          .select('id')
          .single();
        if (school.error) throw school.error;
      }

      if (emailChanged) {
        const result = await supabase.auth.updateUser({ email });
        if (result.error) throw result.error;
      }
      await load(); // reload the saved data from the database
      setNewImage(null);
      setToast({ type: 'success', message: emailChanged ? 'Saved. Check your email to confirm the new address.' : 'Profile saved.' });
    } catch (e) {
      setToast({ type: 'error', message: friendlyError(e) });
    } finally {
      setSaving(false);
    }
  }

  const isPrincipal = form?.role === 'principal';
  const image = newImage?.uri ?? (isPrincipal ? form?.logo : form?.avatar);

  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
      <View className="flex-row items-center gap-3 px-4 py-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="arrow-back" size={26} color="#fff" />
        </Pressable>
        <Text className="text-xl font-extrabold text-white">My profile</Text>
      </View>

      {!form ? (
        loadError ? (
          <View className="flex-1 items-center justify-center gap-4 px-6">
            <Text className="text-center text-white">{loadError}</Text>
            <Button title="Try again" onPress={load} />
          </View>
        ) : (
          <ProfileSkeleton />
        )
      ) : (
        <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="grow">
            <View className="items-center pb-16 pt-2">
              <Pressable accessibilityRole="button" accessibilityLabel={isPrincipal ? 'Change school logo' : 'Change my photo'} onPress={pickImage}>
                <View className="h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-[#FFC83D] bg-white">
                  {image ? (
                    <Image
                      source={{ uri: image }}
                      style={{ width: '100%', height: '100%' }}
                      onError={() => setToast({ type: 'error', message: 'Image could not be loaded.' })}
                    />
                  ) : (
                    <Ionicons name={isPrincipal ? 'school' : 'person'} size={52} color="#0F3D99" />
                  )}
                </View>
                <View className="absolute bottom-0 right-0 h-9 w-9 items-center justify-center rounded-full bg-[#FFC83D]">
                  <Ionicons name="camera" size={18} color="#0A1F4D" />
                </View>
              </Pressable>
              <Text className="mt-3 text-2xl font-extrabold text-white">{isPrincipal ? form.schoolName : form.fullName}</Text>
              <Text className="pb-2 text-sm text-white/70">{form.oldEmail}</Text>
            </View>

            <View className="-mt-8 flex-1 gap-4 rounded-t-[32px] bg-slate-100 px-4 pb-10 pt-5">
              <Section title="Personal details">
                <Row icon="person-outline" label="Your name" value={form.fullName} onChangeText={change('fullName')} editable={isPrincipal} />
                <Row icon="call-outline" label="Phone" value={form.phone} onChangeText={change('phone')} keyboardType="phone-pad" />
                <Row icon="mail-outline" label="Email" value={form.email} onChangeText={change('email')} keyboardType="email-address" autoCapitalize="none" editable={isPrincipal} />
                <Row icon="shield-checkmark-outline" label="Role" value={form.role} editable={false} />
              </Section>
              <Section title="School details">
                {!isPrincipal && form.logo ? (
                  <Image source={{ uri: form.logo }} style={{ width: 56, height: 56, borderRadius: 28, marginTop: 12 }} />
                ) : null}
                <Row icon="school-outline" label="School name" value={form.schoolName} onChangeText={change('schoolName')} editable={isPrincipal} />
                <Row icon="call-outline" label="School phone" value={form.schoolPhone} onChangeText={change('schoolPhone')} editable={isPrincipal} keyboardType="phone-pad" />
                <Row icon="location-outline" label="School address" value={form.address} onChangeText={change('address')} editable={isPrincipal} />
              </Section>
              <Button title="Save changes" loading={saving} onPress={save} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      <Toast toast={toast} onHide={() => setToast(null)} />
    </SafeAreaView>
  );
}