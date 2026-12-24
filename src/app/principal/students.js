import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import { supabase } from '../../lib/supabase';

function nextRoll(list) {
  const numbers = list.map((s) => Number(s.roll_no)).filter(Number.isInteger);
  return String(Math.max(0, ...numbers) + 1);
}

export default function Students() {
  const { id, title } = useLocalSearchParams();
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [name, setName] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [fetching, setFetching] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const { data, error } = await supabase.from('students').select('id, name, roll_no').eq('class_id', id);
    setFetching(false);
    if (error) return setMessage(error.message);
    const list = data.sort((a, b) => (a.roll_no ?? '').localeCompare(b.roll_no ?? '', undefined, { numeric: true }));
    setStudents(list);
    return list;
  }

  useEffect(() => {
    load();
  }, [id]);

  // No student = add mode, with a student = edit mode
  function openSheet(student) {
    setMessage('');
    setEditId(student?.id ?? null);
    setName(student?.name ?? '');
    setRollNo(student ? student.roll_no ?? '' : nextRoll(students));
    setOpen(true);
  }

  async function saveStudent() {
    if (!name.trim()) return setMessage('Enter the student name.');
    setMessage('');
    setSaving(true);
    try {
      const values = { name: name.trim(), roll_no: rollNo.trim() || null };
      if (editId) {
        const { error } = await supabase.from('students').update(values).eq('id', editId).select('id').single();
        if (error) throw error;
        await load();
        setOpen(false);
      } else {
        const { data: room, error: classError } = await supabase.from('classes').select('school_id').eq('id', id).single();
        if (classError) throw classError;
        const { error } = await supabase.from('students').insert({ ...values, class_id: id, school_id: room.school_id });
        if (error) throw error;
        setMessage(`${values.name} added ✓`);
        setName('');
        const list = await load();
        if (list) setRollNo(nextRoll(list));
      }
    } catch (e) {
      setMessage(e.code === '23505' ? 'This roll number is already used in this class.' : e.message);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert('Delete student?', `${name} and all their attendance will be permanently deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('students').delete().eq('id', editId);
          if (error) return setMessage(error.message);
          setOpen(false);
          await load();
        },
      },
    ]);
  }

  const query = search.trim().toLowerCase();
  const shown = students.filter((s) => s.name.toLowerCase().includes(query) || s.roll_no?.toLowerCase() === query);

  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScreenHeader title={title} />

      <View className="flex-1 overflow-hidden rounded-t-[32px] bg-page">
        {students.length > 0 && (
          <View className="px-5 pt-5">
            <TextInput
              accessibilityLabel="Search students"
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name or roll number"
              placeholderTextColor="#8A9B95"
              className="rounded-xl border border-brand/10 bg-white px-4 py-3 text-brand"
            />
            <Text className="mt-3 text-lg font-extrabold text-brand">Students ({shown.length})</Text>
          </View>
        )}

        <FlatList
          data={shown}
          keyExtractor={(item) => item.id}
          contentContainerClassName="gap-3 p-5 pb-28"
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            fetching ? (
              <Skeleton rows={8} />
            ) : students.length ? (
              <Text className="py-10 text-center text-muted">No match for “{search}”.</Text>
            ) : (
              <View className="items-center px-6 py-16">
                <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/40">
                  <Text className="text-4xl">🎓</Text>
                </View>
                <Text className="mt-5 text-xl font-extrabold text-brand">No students yet</Text>
                <Text className="mt-2 text-center text-muted">Tap the + button to add the first student to this class.</Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <View className="flex-row items-center rounded-3xl bg-white">
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/principal/attendance', params: { id, title } })}
                className="flex-1 flex-row items-center gap-4 p-4 active:opacity-70"
              >
                <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime">
                  <Text className="font-extrabold text-brand">{item.roll_no ?? '–'}</Text>
                </View>
                <Text className="flex-1 text-base font-bold text-brand">{item.name}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.name}`}
                onPress={() => openSheet(item)}
                className="h-16 w-14 items-center justify-center active:opacity-60"
              >
                <Text className="text-2xl font-bold text-muted">⋮</Text>
              </Pressable>
            </View>
          )}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add student"
          onPress={() => openSheet()}
          className="absolute bottom-6 right-6 h-16 w-16 items-center justify-center rounded-full bg-brand active:opacity-80"
        >
          <Text className="text-3xl text-lime">+</Text>
        </Pressable>
      </View>

      <BottomSheet visible={open} onClose={() => setOpen(false)}>
        <Text className="text-xl font-extrabold text-brand">{editId ? 'Edit student' : 'Add student'}</Text>
        <Field label="Student name" value={name} onChangeText={setName} placeholder="e.g. Ahmed Khan" />
        <Field label="Roll number" value={rollNo} onChangeText={setRollNo} keyboardType="number-pad" placeholder="e.g. 1" />
        {message ? <Text className="text-brand">{message}</Text> : null}
        <Button title={editId ? 'Save changes' : 'Add student'} loading={saving} onPress={saveStudent} />
        {editId ? (
          <Pressable accessibilityRole="button" onPress={confirmDelete} className="min-h-[48px] items-center justify-center">
            <Text className="font-bold text-red-700">Delete student</Text>
          </Pressable>
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}