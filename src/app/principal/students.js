import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import { supabase } from '../../lib/supabase';

export default function Students() {
  const { id, title } = useLocalSearchParams();
  const [students, setStudents] = useState([]);
  const [name, setName] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [fetching, setFetching] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const { data, error } = await supabase.from('students').select('id, name, roll_no').eq('class_id', id).order('name');
    setFetching(false);
    if (error) return setMessage(error.message);
    setStudents(data);
  }

  useEffect(() => {
    load();
  }, [id]);

  async function addStudent() {
    if (!name.trim()) return setMessage('Enter the student name.');
    setMessage('');
    setSaving(true);
    try {
      const { data: room, error: classError } = await supabase.from('classes').select('school_id').eq('id', id).single();
      if (classError) throw classError;

      const { error } = await supabase.from('students').insert({
        name: name.trim(),
        roll_no: rollNo.trim() || null,
        class_id: id,
        school_id: room.school_id,
      });
      if (error) throw error;
      setName('');
      setRollNo('');
      await load();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
      <StatusBar style="light" />
      <ScreenHeader title={title} />

      <FlatList
        className="flex-1 rounded-t-[32px] bg-page"
        data={students}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-3 p-5 pb-10"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View className="gap-3">
            <View className="gap-3 rounded-3xl bg-white p-4">
              <Field label="Student name" value={name} onChangeText={setName} />
              <Field label="Roll number" value={rollNo} onChangeText={setRollNo} keyboardType="number-pad" />
              {message ? <Text className="text-red-700">{message}</Text> : null}
              <Button title="Add student" loading={saving} onPress={addStudent} />
            </View>
            <Text className="mt-3 text-lg font-extrabold text-brand">Students ({students.length})</Text>
          </View>
        }
        ListEmptyComponent={fetching ? <Skeleton /> : <Text className="py-6 text-center text-muted">No students yet.</Text>}
        renderItem={({ item }) => (
          <View className="flex-row items-center gap-4 rounded-3xl bg-white p-4">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime">
              <Text className="font-extrabold text-brand">{item.roll_no ?? '–'}</Text>
            </View>
            <Text className="flex-1 text-base font-bold text-brand">{item.name}</Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}