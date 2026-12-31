import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, HomeworkSkeleton } from '../../components/CardStates';
import Toast from '../../components/Toast';
import { fmt } from '../../lib/attendance';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

const SUBJECTS = ['Maths', 'Science', 'English', 'Urdu'];
const AVATARS = ['#F59E0B', '#2F80ED', '#7C3AED', '#10B981', '#EF4444'];

const card = 'mx-4 mt-4 rounded-2xl bg-white p-4';
const input = 'rounded-xl border border-slate-200 bg-[#F3F6FC] px-3 py-3 text-[#0A1F4D]';

// Percentage ke hisaab se rang (groups dashboard wale hi hain)
function grade(pct) {
  if (pct >= 80) return ['bg-emerald-100', 'text-emerald-700'];
  if (pct >= 60) return ['bg-blue-100', 'text-blue-700'];
  if (pct >= 40) return ['bg-amber-100', 'text-amber-700'];
  return ['bg-red-100', 'text-red-600'];
}

// Incharge aur subject dono wali classes
async function fetchClasses() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please log in again.');
  const userId = session.user.id;
  const [own, subjects] = await Promise.all([
    supabase.from('classes').select('id, name').eq('teacher_id', userId),
    supabase.from('class_subjects').select('class_id, classes(name)').eq('teacher_id', userId),
  ]);
  const error = own.error || subjects.error;
  if (error) throw error;
  const names = new Map([
    ...own.data.map((c) => [c.id, c.name]),
    ...subjects.data.map((s) => [s.class_id, s.classes?.name]),
  ]);
  return [...names].map(([id, name]) => ({ id, name }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
}

function Chip({ label, active, onPress }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={`rounded-full px-4 py-2 ${active ? 'bg-[#0A6CFF]' : 'bg-[#F3F6FC]'}`}>
      <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-600'}`}>{label}</Text>
    </Pressable>
  );
}

function Stat({ label, value }) {
  return (
    <View className="flex-1 items-center rounded-2xl bg-white/10 py-3">
      <Text className="text-xl font-extrabold text-white">{value}</Text>
      <Text className="text-[11px] font-semibold text-white/70">{label}</Text>
    </View>
  );
}

function Label({ children }) {
  return <Text className="mb-1.5 mt-3 text-xs font-bold text-slate-500">{children}</Text>;
}

export default function Results() {
  const [classes, setClasses] = useState(null);
  const [classId, setClassId] = useState(null);
  const [students, setStudents] = useState(null);
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [total, setTotal] = useState('100');
  const [marks, setMarks] = useState({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const fail = (message) => setToast({ type: 'error', message });

  useEffect(() => {
    fetchClasses()
      .then((list) => { setClasses(list); setClassId(list[0]?.id ?? null); })
      .catch((e) => { setClasses([]); fail(friendlyError(e)); });
  }, []);

  useEffect(() => {
    if (!classId) return;
    let active = true;
    setStudents(null);
    setMarks({});
    supabase.from('students').select('*').eq('class_id', classId).then(({ data, error }) => {
      if (!active) return;
      if (error) fail(friendlyError(error));
      setStudents(data ?? []);
    });
    return () => { active = false; };
  }, [classId]);

  const max = Number(total);
  const valid = (value) => Number(value) >= 0 && Number(value) <= max;
  const entered = Object.entries(marks).filter(([, value]) => value.trim() !== '');
  const good = max > 0 ? entered.filter(([, value]) => valid(value)) : [];
  const average = good.length
    ? `${Math.round((good.reduce((t, [, value]) => t + Number(value), 0) / (good.length * max)) * 100)}%`
    : '—';

  async function save() {
    if (await isOffline()) return fail('Internet connection required.');
    if (!subject.trim() || !title.trim() || !(max > 0)) return fail('Subject, test name and total marks are required.');
    if (!entered.length) return fail('Enter marks for at least one student.');
    if (entered.some(([, value]) => !valid(value))) return fail(`Marks must be between 0 and ${max}.`);

    setSaving(true);
    const { error } = await supabase.from('test_results').upsert(
      entered.map(([student_id, value]) => ({
        student_id,
        subject: subject.trim(),
        title: title.trim(),
        marks: Number(value),
        total: max,
        exam_date: fmt(new Date()),
      })),
      { onConflict: 'student_id,subject,title,exam_date' }
    );
    setSaving(false);
    if (error) return fail(friendlyError(error));
    setMarks({});
    setToast({ type: 'success', message: `${subject.trim()} results saved.` });
  }

  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
      <StatusBar style="light" />
      <View className="flex-row items-center gap-3 px-4 py-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={26} color="#fff" />
        </Pressable>
        <Text className="flex-1 text-xl font-extrabold text-white">
          Class <Text className="text-[#4CC3FF]">Results</Text>
        </Text>
        <Ionicons name="trophy" size={24} color="#FFC83D" />
      </View>

      <KeyboardAvoidingView className="flex-1 bg-[#F3F6FC]" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="pb-6" keyboardShouldPersistTaps="handled" bounces={false} overScrollMode="never">
          <View className="flex-row gap-3 rounded-b-[32px] bg-[#0F3D99] px-5 pb-5 pt-1">
            <Stat label="Students" value={students?.length ?? '…'} />
            <Stat label="Marked" value={entered.length} />
            <Stat label="Average" value={average} />
          </View>

          {!classes ? (
            <View className={card}><HomeworkSkeleton /></View>
          ) : !classes.length ? (
            <View className={card}>
              <EmptyState icon="school-outline" title="No class assigned yet" message="Results can be added once the principal assigns you a class." />
            </View>
          ) : (
            <>
              <View className={card}>
                <Text className="text-base font-extrabold text-[#0A1F4D]">Test Details</Text>

                <Label>Class</Label>
                <View className="flex-row flex-wrap gap-2">
                  {classes.map((c) => <Chip key={c.id} label={c.name} active={c.id === classId} onPress={() => setClassId(c.id)} />)}
                </View>

                <Label>Subject</Label>
                <View className="mb-2 flex-row flex-wrap gap-2">
                  {SUBJECTS.map((name) => <Chip key={name} label={name} active={name === subject} onPress={() => setSubject(name)} />)}
                </View>
                <TextInput className={input} placeholder="Or type another subject" placeholderTextColor="#94A3B8" value={subject} onChangeText={setSubject} />

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Label>Test name</Label>
                    <TextInput className={input} placeholder="Monthly Test" placeholderTextColor="#94A3B8" value={title} onChangeText={setTitle} />
                  </View>
                  <View className="w-24">
                    <Label>Total</Label>
                    <TextInput className={`text-center ${input}`} keyboardType="numeric" value={total} onChangeText={setTotal} />
                  </View>
                </View>
              </View>

              <View className={card}>
                <Text className="mb-2 text-base font-extrabold text-[#0A1F4D]">Student Marks</Text>
                {!students ? <HomeworkSkeleton /> : !students.length ? (
                  <EmptyState icon="people-outline" title="No students yet" message="Students added to this class will appear here." />
                ) : students.map((s, i) => {
                  const name = s.name ?? s.full_name ?? 'Student';
                  const value = marks[s.id] ?? '';
                  const filled = value.trim() !== '';
                  const ok = filled && max > 0 && valid(value);
                  const pct = ok ? Math.round((Number(value) / max) * 100) : null;
                  const [bg, color] = ok ? grade(pct) : ['bg-slate-100', 'text-slate-400'];
                  return (
                    <View key={s.id} className={`flex-row items-center gap-3 py-2.5 ${i ? 'border-t border-slate-100' : ''}`}>
                      <View className="h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: AVATARS[i % AVATARS.length] }}>
                        <Text className="font-extrabold text-white">{name.trim().charAt(0).toUpperCase()}</Text>
                      </View>
                      <Text numberOfLines={1} className="flex-1 text-sm font-bold text-[#0A1F4D]">{name}</Text>
                      <View className={`w-14 items-center rounded-lg py-1 ${bg}`}>
                        <Text className={`text-xs font-bold ${color}`}>{ok ? `${pct}%` : '—'}</Text>
                      </View>
                      <TextInput
                        accessibilityLabel={`Marks for ${name}`}
                        className={`w-16 rounded-xl border bg-[#F3F6FC] py-2.5 text-center font-bold text-[#0A1F4D] ${filled && !ok ? 'border-red-500' : 'border-slate-200'}`}
                        placeholder="0"
                        placeholderTextColor="#94A3B8"
                        keyboardType="numeric"
                        value={value}
                        onChangeText={(text) => setMarks((m) => ({ ...m, [s.id]: text }))}
                      />
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>

        {students?.length ? (
          <SafeAreaView edges={['bottom']} className="border-t border-slate-100 bg-white">
            <View className="px-4 py-3">
              <Pressable accessibilityRole="button" disabled={saving} onPress={save} className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl bg-[#0A6CFF] active:opacity-80">
                {saving ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <Ionicons name="cloud-upload" size={20} color="#fff" />
                    <Text className="text-base font-extrabold text-white">Save Results{entered.length ? ` · ${entered.length}` : ''}</Text>
                  </>
                )}
              </Pressable>
            </View>
          </SafeAreaView>
        ) : null}
      </KeyboardAvoidingView>

      <Toast toast={toast} onHide={() => setToast(null)} />
    </SafeAreaView>
  );
}