import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import { supabase } from '../../lib/supabase';

export default function Classes() {
  const [classes, setClasses] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const { data, error } = await supabase.from('classes').select('id, name').order('name');
    setFetching(false);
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
      <ScreenHeader title="Classes" />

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
        ListEmptyComponent={fetching ? <Skeleton /> : <Text className="py-6 text-center text-muted">No classes yet. Add your first class.</Text>}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/principal/students', params: { id: item.id, title: item.name } })}
            className="flex-row items-center gap-4 rounded-3xl bg-white p-4 active:opacity-70"
          >
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime">
              <Text className="text-lg font-extrabold text-brand">{item.name.charAt(0).toUpperCase()}</Text>
            </View>
            <Text className="flex-1 text-base font-bold text-brand">{item.name}</Text>
            <Text className="text-2xl text-muted">›</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}