import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import { supabase } from '../../lib/supabase';

export default function Classes() {
  const [classes, setClasses] = useState([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const { data, error } = await supabase.from('classes').select('id, name').order('name');
    if (error) return setMessage(error.message);
    setClasses(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function addClass() {
    if (!name.trim()) return setMessage('Enter a class name.');
    setMessage('');
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('school_id')
        .eq('id', session.user.id)
        .single();
      if (profileError) throw profileError;

      const { error } = await supabase.from('classes').insert({ name: name.trim(), school_id: profile.school_id });
      if (error) throw error;
      setName('');
      await load();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
      <StatusBar style="light" />

      <View className="flex-row items-center justify-between px-4 py-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} className="h-12 w-12 items-center justify-center rounded-2xl bg-white/10 active:opacity-70">
          <Text className="text-2xl text-white">←</Text>
        </Pressable>
        <Text className="text-xl font-extrabold text-white">Classes</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Help" onPress={() => {
          // TODO: help modal
        }} className="h-12 w-12 items-center justify-center rounded-2xl bg-lime active:opacity-70">
          <Text className="text-xl font-extrabold text-brand">?</Text>
        </Pressable>
      </View>

      <FlatList
        className="flex-1 rounded-t-[32px] bg-page"
        data={classes}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-3 p-5 pb-10"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View className="gap-3">
            <View className="gap-3 rounded-3xl bg-white p-4">
              <Field label="New class" value={name} onChangeText={setName} placeholder="e.g. Class 6-A" />
              {message ? <Text className="text-red-700">{message}</Text> : null}
              <Button title="Add class" loading={loading} onPress={addClass} />
            </View>
            <Text className="mt-3 text-lg font-extrabold text-brand">All classes ({classes.length})</Text>
          </View>
        }
        ListEmptyComponent={<Text className="py-6 text-center text-muted">No classes yet. Add your first class.</Text>}
        renderItem={({ item }) => (
          <View className="flex-row items-center gap-4 rounded-3xl bg-white p-4">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime">
              <Text className="text-lg font-extrabold text-brand">{item.name.charAt(0).toUpperCase()}</Text>
            </View>
            <Text className="flex-1 text-base font-bold text-brand">{item.name}</Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}