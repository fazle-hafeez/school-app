import { Ionicons } from '@expo/vector-icons';
import * as Network from 'expo-network';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import OfflineEmpty from '../../components/OfflineEmpty';
import ReasonInput from '../../components/ReasonInput';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { isPending, queue, read, sync, write } from '../../lib/attendanceStore';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { fetchCalendar, offReason } from '../../lib/schoolCalendar';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const BADGE = {
  present: ['bg-emerald-100', 'text-emerald-700'],
  absent: ['bg-red-100', 'text-red-700'],
  leave: ['bg-amber-100', 'text-amber-700'],
};
const ICONS = { present: 'checkmark-circle', absent: 'close-circle', leave: 'document-text' };

function toDay(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const byRoll = (a, b) => (a.roll_no ?? '').localeCompare(b.roll_no ?? '', undefined, { numeric: true });

function nextRoll(list) {
  const numbers = list.map((s) => Number(s.roll_no)).filter(Number.isInteger);
  return String(Math.max(0, ...numbers) + 1);
}

function Action({ icon, label, onPress, danger }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[52px] flex-row items-center gap-4 rounded-2xl bg-white px-4 active:opacity-60">
      <Ionicons name={icon} size={22} color={danger ? '#B91C1C' : '#0B2E26'} />
      <Text className={`text-base font-semibold ${danger ? 'text-red-700' : 'text-brand'}`}>{label}</Text>
    </Pressable>
  );
}

function Avatar({ student }) {
  const [broken, setBroken] = useState(false);
  if (student.avatar_url && !broken) {
    return <Image source={{ uri: student.avatar_url }} onError={() => setBroken(true)} style={{ width: 48, height: 48, borderRadius: 24 }} />;
  }
  return (
    <View className="h-12 w-12 items-center justify-center rounded-full bg-[#0F3D99]">
      <Text className="text-lg font-extrabold text-white">{student.name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export default function Students() {
  const { id, title, date: dateParam } = useLocalSearchParams();
  const date = dateParam || toDay(new Date());
  const isToday = date === toDay(new Date());
  const isPast = date < toDay(new Date());
  const key = `attendance:${id}:${date}`;

  const [allStudents, setAllStudents] = useState([]);
  const students = allStudents; // all students on every date
  const [marks, setMarks] = useState({});
  const [reasons, setReasons] = useState({});
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('form'); // 'actions' | 'leave' | 'password' | 'parent' | 'form'
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [joinedOn, setJoinedOn] = useState(toDay(new Date()));
  const [reason, setReason] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [resetInfo, setResetInfo] = useState(null); // to show the new login
  const [parent, setParent] = useState({ name: '', email: '', password: '' });
  const changeParent = (field) => (value) => setParent((old) => ({ ...old, [field]: value }));
  const [fetching, setFetching] = useState(true);
  const [offline, setOffline] = useState(false); // offline with no cache
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const reconnected = useReconnect();
  const [calendar, setCalendar] = useState(null);
  // Name of the holiday or weekly day off for this date; null on a school day
  const holiday = offReason(calendar, date);
  const holidayMessage = `${holiday}: you cannot mark attendance ${isToday ? 'today' : 'on this date'}.`;
  const [deleting, setDeleting] = useState(false);
  // Remember the role on the phone so buttons also show offline
  const [role, setRole] = useState(() => read('students:role', null));
  const canManage = role === 'principal' || role === 'teacher'; // add and edit
  const canDelete = role === 'principal';
  // Only the principal can change attendance marked on a past date
  const isLocked = (studentId) => isPast && role !== 'principal' && Boolean(marks[studentId]);

  const showError = (message) => setToast({ type: 'error', message });
  const showSuccess = (message) => setToast({ type: 'success', message });
  const hideToast = () => setToast(null);

  useEffect(() => {
    isOffline()
      .then(async (noNet) => {
        if (noNet) return;
        const p = await getProfile();
        if (!p?.role) return;
        setRole(p.role);
        write('students:role', p.role);
      })
      .catch(() => { });
  }, [reconnected]);

  // Without internet, show a message and send nothing to the server
  async function online() {
    const net = await Network.getNetworkStateAsync();
    if (net.isConnected === false || net.isInternetReachable === false) {
      setOpen(false); // close the open modal
      showError('Internet connection required.');
      return false;
    }
    return true;
  }

  async function load() {
    // Show data saved on the phone first
    const cached = read(`students:${id}`, null);
    if (cached) {
      setAllStudents(cached);
      setMarks(read(key, {}));
      setReasons(read(`${key}:reasons`, {}));
      setFetching(false);
    }

    // Do not call the server when offline
    const noNet = await isOffline();
    setOffline(noNet && !cached);
    if (noNet) {
      setFetching(false);
      return cached ?? [];
    }

    await sync();

    const { data, error } = await supabase.from('students').select('id, name, roll_no, joined_on, user_id').eq('class_id', id);
    const list = data ? data.sort(byRoll) : read(`students:${id}`, []);
    if (data) {
      const ids = list.map((s) => s.user_id).filter(Boolean);
      if (ids.length) {
        const profiles = await supabase.from('profiles').select('id, avatar_url').in('id', ids);
        if (!profiles.error) {
          const photos = new Map(profiles.data.map((p) => [p.id, p.avatar_url]));
          list.forEach((s) => { s.avatar_url = photos.get(s.user_id) ?? null; });
        }
      }
    }
    // No message if a saved list is already showing
    if (error && !cached) showError('No internet connection.');
    if (!error) write(`students:${id}`, list);

    let saved = read(key, {});
    let notes = read(`${key}:reasons`, {});
    if (!isPending(key)) {
      const server = await supabase.from('attendance').select('student_id, status, reason').eq('date', date).in('student_id', list.map((s) => s.id));
      if (!server.error) {
        saved = Object.fromEntries(server.data.map((r) => [r.student_id, r.status]));
        notes = Object.fromEntries(server.data.map((r) => [r.student_id, r.reason ?? '']));
        write(key, saved);
        write(`${key}:reasons`, notes);
      }
    }

    setAllStudents(list);
    setMarks(saved);
    setReasons(notes);
    setFetching(false);
    return list;
  }

  // Refresh the list when returning to the screen
  useFocusEffect(
    useCallback(() => {
      fetchCalendar().then(setCalendar).catch(() => { });
      load().catch((e) => {
        showError(friendlyError(e));
        setFetching(false);
      });
    }, [id, date, reconnected])
  );

  async function refresh() {
    if (!(await online())) return; // only a message when offline
    setRefreshing(true);
    try {
      await load();
    } catch (e) {
      showError(friendlyError(e));
    } finally {
      setRefreshing(false);
    }
  }

  function toRows(statuses, notes, list) {
    return list
      .filter((s) => statuses[s.id])
      .map((s) => ({ student_id: s.id, date, status: statuses[s.id], reason: statuses[s.id] === 'leave' ? notes[s.id] || null : null }));
  }

  // Saves on the phone first, then sends to Supabase
  async function mark(ids, status, note = '') {
    if (!(await online())) return;
    // Check again, the holiday may have been added after this screen opened
    const latest = await fetchCalendar().catch(() => calendar);
    const reasonOff = offReason(latest, date);
    if (reasonOff) {
      setCalendar(latest);
      setOpen(false);
      return showError(`${reasonOff}: you cannot mark attendance ${isToday ? 'today' : 'on this date'}.`);
    }
    if (ids.some(isLocked)) return showError('Only the principal can change past attendance.');
    const nextMarks = { ...marks };
    const nextReasons = { ...reasons };
    ids.forEach((studentId) => {
      nextMarks[studentId] = status;
      nextReasons[studentId] = note;
    });
    setMarks(nextMarks);
    setReasons(nextReasons);
    setOpen(false);
    write(key, nextMarks);
    write(`${key}:reasons`, nextReasons);
    queue(key, toRows(nextMarks, nextReasons, students));
    const error = await sync();

    const who = ids.length === 1 ? students.find((s) => s.id === ids[0])?.name : `${ids.length} students`;
    if (error) showError(`Attendance for ${who} is saved on this phone but not yet synced to the server.`);
  }

  async function openActions(student) {
    setSelected(student);
    setView('actions');
    setOpen(true);
  }

  async function openForm(student) {
    if (!(await online())) return;
    setSelected(student ?? null);
    setName(student?.name ?? '');
    setRollNo(student ? student.roll_no ?? '' : nextRoll(allStudents));
    setJoinedOn(student ? student.joined_on ?? '' : toDay(new Date()));
    setView('form');
    setOpen(true);
  }

  async function openAccount(student) {
    if (!(await online())) return;
    setOpen(false);
    router.push({ pathname: '/principal/create-student', params: { studentId: student.id, name: student.name } });
  }

  async function openParent() {
    if (!(await online())) return;
    setParent({ name: '', email: '', password: '' });
    setView('parent');
  }

  async function addParent() {
    const values = { name: parent.name.trim(), email: parent.email.trim().toLowerCase(), password: parent.password };
    if (!values.name) return showError("Please enter the parent's name.");
    if (!/^\S+@\S+\.\S+$/.test(values.email)) return showError('Please enter a valid email.');
    if (values.password.length < 8) return showError('Password is too short. Use at least 8 characters.');
    if (!(await online())) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-parent', { body: { studentId: selected.id, ...values } });
      if (error) {
        const info = await error.context?.json?.().catch(() => null);
        throw new Error(info?.error ?? error.message);
      }
      setOpen(false);
      showSuccess(data.existing
        ? `${selected.name} was linked to the existing parent account. The password was not changed.`
        : `Parent account created for ${selected.name}.`);
    } catch (e) {
      showError(`Could not add the parent: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function saveStudent() {
    if (!name.trim()) return showError("Student name is missing. Please enter the student's full name.");
    if (!selected && joinedOn) {
      const [y, m, d] = joinedOn.split('-').map(Number);
      if (toDay(new Date(y, m - 1, d)) !== joinedOn || joinedOn > toDay(new Date())) {
        return showError('Invalid joining date. Use YYYY-MM-DD and do not pick a future date.');
      }
    }
    if (!(await online())) return;
    setSaving(true);
    try {
      const values = { name: name.trim(), roll_no: rollNo.trim() || null };
      if (selected) {
        const { error } = await supabase.from('students').update(values).eq('id', selected.id).select('id').single();
        if (error) throw error;
        await load();
        setOpen(false);
        showSuccess(`Changes to ${values.name}'s details have been saved.`);
      } else {
        const { data: room, error: classError } = await supabase.from('classes').select('school_id').eq('id', id).single();
        if (classError) throw classError;
        const { error } = await supabase.from('students').insert({ ...values, joined_on: joinedOn || undefined, class_id: id, school_id: room.school_id });
        if (error) throw error;
        setName('');
        setRollNo(nextRoll(await load()));
        showSuccess(`${values.name} has been added to this class. You can add the next student.`);
      }
    } catch (e) {
      showError(
        e.code === '23505'
          ? `Roll number ${rollNo.trim()} is already used in this class. Please choose another one.`
          : `Could not save the student: ${e.message}`
      );
    } finally {
      setSaving(false);
    }
  }

  // Close the sheet first, then open the modal (iOS cannot switch both at once)
  async function askDelete() {
    if (!(await online())) return;
    setOpen(false);
    setTimeout(() => setConfirming(true), 350);
  }

  async function deleteStudent() {
    if (!(await online())) return setConfirming(false);
    setDeleting(true);
    try {
      const { error } = await supabase.from('students').delete().eq('id', selected.id).select('id').single();
      if (error) throw error;
      // Drop this student from anything still waiting to sync
      if (isPending(key)) queue(key, toRows(marks, reasons, students.filter((s) => s.id !== selected.id)));
      await load();
      showSuccess(`${selected.name} and their attendance records have been deleted.`);
    } catch (e) {
      showError(`Could not delete ${selected.name}: ${e.message}`);
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  }

  async function callReset(body) {
    const { data, error } = await supabase.functions.invoke('reset-student-password', { body });
    if (error) {
      const info = await error.context?.json?.().catch(() => null);
      throw new Error(info?.error ?? error.message);
    }
    return data;
  }

  async function openPassword(student) {
    if (!(await online())) return;
    setNewPassword('');
    setLoginEmail('');
    setView('password');
    try {
      const data = await callReset({ studentId: student.id });
      setLoginEmail(data.email);
    } catch (e) {
      showError(`Could not load the email: ${e.message}`);
    }
  }

  // Set a new password if the student forgets it
  async function resetPassword() {
    if (newPassword.length < 8) return showError('Password is too short. Use at least 8 characters.');
    if (!(await online())) return;
    setSaving(true);
    try {
      const data = await callReset({ studentId: selected.id, password: newPassword });
      setOpen(false);
      const info = `Login: ${data.email}\nNew password: ${newPassword}`;
      setTimeout(() => setResetInfo(info), 350); // let the sheet close first
    } catch (e) {
      showError(`Could not reset the password: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  const query = search.trim().toLowerCase();
  const shown = students.filter((s) => s.name.toLowerCase().includes(query) || s.roll_no?.toLowerCase() === query);
  const unmarked = students.filter((s) => !marks[s.id]);

  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScreenHeader title={isToday ? title : `${title} · ${date}`} />

      <View className="flex-1 overflow-hidden rounded-t-[32px] bg-page">
        {holiday ? (
          <View accessibilityRole="alert" className="mx-5 mt-5 flex-row items-center gap-3 rounded-2xl bg-red-100 p-4">
            <Ionicons name="sunny-outline" size={24} color="#B91C1C" />
            <Text className="flex-1 font-bold text-red-700">{holidayMessage}</Text>
          </View>
        ) : null}

        {students.length > 0 && (
          <View className="gap-3 px-5 pt-5">
            <TextInput
              accessibilityLabel="Search students"
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name or roll number"
              placeholderTextColor="#8A9B95"
              className="rounded-xl border border-brand/10 bg-white px-4 py-3 text-brand"
            />
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-extrabold text-brand">Students ({shown.length})</Text>
              {!holiday && unmarked.length > 0 && (
                <Pressable accessibilityRole="button" onPress={() => mark(unmarked.map((s) => s.id), 'present')} className="min-h-[44px] justify-center rounded-full bg-lime px-4">
                  <Text className="text-xs font-bold text-brand">Mark remaining present</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        <FlatList
          data={shown}
          keyExtractor={(item) => item.id}
          contentContainerClassName="gap-3 p-5 pb-28"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              colors={['#0B2E26']}
              tintColor="#0B2E26"
            />
          }
          ListEmptyComponent={
            fetching ? (
              <Skeleton rows={8} />
            ) : offline && !students.length ? (
              <OfflineEmpty />
            ) : students.length ? (
              <Text className="py-10 text-center text-muted">No match for “{search}”.</Text>
            ) : (
              <View className="items-center px-6 py-16">
                <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/40">
                  <Ionicons name="school" size={40} color="#0B2E26" />
                </View>
                <Text className="mt-5 text-xl font-extrabold text-brand">No students yet</Text>
                <Text className="mt-2 text-center text-muted">
                  {isToday && canManage ? 'Tap the + button to add the first student to this class.' : 'No student in this class yet.'}
                </Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const status = holiday ? null : marks[item.id];
            const note = status === 'leave' ? reasons[item.id] : '';
            return (
              <Pressable accessibilityRole="button" onPress={() => openActions(item)} className="rounded-3xl bg-white p-4 active:opacity-70">
                <View className="flex-row items-center gap-3">
                  <Avatar student={item} />

                  <View className="flex-1">
                    <Text numberOfLines={1} className="text-base font-bold capitalize text-brand">{item.name}</Text>
                    <Text className="text-xs text-muted">Roll no. {item.roll_no ?? '–'}</Text>
                  </View>

                  <View className={`rounded-full px-3 py-1 ${status ? BADGE[status][0] : 'bg-slate-100'}`}>
                    <Text className={`text-xs font-bold capitalize ${status ? BADGE[status][1] : 'text-slate-500'}`}>{status ?? (holiday ? 'Holiday' : 'Not marked')}</Text>
                  </View>
                  {isLocked(item.id) && <Ionicons name="lock-closed" size={16} color="#B45309" />}
                  <Ionicons name="ellipsis-vertical" size={20} color="#4F625C" />
                </View>

                {note ? (
                  <View className="ml-[60px] mt-3 flex-row items-start gap-2 rounded-xl bg-page px-3 py-2">
                    <Ionicons name="chatbubble-ellipses-outline" size={16} color="#B45309" />
                    <Text className="flex-1 text-sm text-brand">{note}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          }}
        />

        {isToday && canManage && !fetching && (
          <Pressable accessibilityRole="button" accessibilityLabel="Add student" onPress={() => openForm()} className="absolute bottom-6 right-6 h-16 w-16 items-center justify-center rounded-full bg-brand active:opacity-80">
            <Ionicons name="add" size={32} color="#C8F560" />
          </Pressable>
        )}
      </View>

      <BottomSheet visible={open} onClose={() => setOpen(false)}>
        {view === 'actions' && selected && (
          <>
            <Text className="text-xl font-extrabold text-brand">{selected.name}</Text>
            {holiday ? (
              <View className="flex-row items-center gap-3 rounded-2xl bg-red-100 px-4 py-3">
                <Ionicons name="sunny-outline" size={20} color="#B91C1C" />
                <Text className="flex-1 text-sm font-semibold text-red-700">{holidayMessage}</Text>
              </View>
            ) : isLocked(selected.id) ? (
              <View className="flex-row items-center gap-3 rounded-2xl bg-peach px-4 py-3">
                <Ionicons name="lock-closed" size={20} color="#B45309" />
                <Text className="flex-1 text-sm font-semibold text-brand">Attendance is locked. Only the principal can change it.</Text>
              </View>
            ) : (
              <>
                <Action icon={ICONS.present} label="Mark present" onPress={() => mark([selected.id], 'present')} />
                <Action icon={ICONS.absent} label="Mark absent" onPress={() => mark([selected.id], 'absent')} />
                <Action
                  icon={ICONS.leave}
                  label="Mark leave"
                  onPress={async () => {
                    if (!(await online())) return;
                    setReason(reasons[selected.id] ?? '');
                    setView('leave');
                  }}
                />
              </>
            )}
            {canManage && (
              <>
                {selected.user_id ? (
                  <Action
                    icon="key-outline"
                    label="Reset password"
                    onPress={() => openPassword(selected)}
                  />
                ) : (
                  <Action icon="person-add-outline" label="Create account" onPress={() => openAccount(selected)} />
                )}
                {role === 'principal' && <Action icon="people-outline" label="Add parent" onPress={openParent} />}
                <Action icon="create-outline" label="Edit student" onPress={() => openForm(selected)} />
                {canDelete && <Action icon="trash-outline" label="Delete student" danger onPress={askDelete} />}
              </>
            )}
          </>
        )}

        {view === 'leave' && selected && (
          <>
            <Text className="text-xl font-extrabold text-brand">Leave for {selected.name}</Text>
            <ReasonInput value={reason} onChangeText={setReason} />
            <Button title="Save leave" onPress={() => mark([selected.id], 'leave', reason.trim())} />
          </>
        )}

        {view === 'password' && selected && (
          <>
            <Text className="text-xl font-extrabold text-brand">New password for {selected.name}</Text>
            <Text className="font-semibold text-brand">Email</Text>
            <View accessibilityState={{ disabled: true }} className="min-h-[52px] justify-center rounded-xl border border-brand/10 bg-brand/10 px-4">
              <Text selectable className="text-muted">{loginEmail || 'Loading...'}</Text>
            </View>
            <Field label="New password" value={newPassword} onChangeText={setNewPassword} autoCapitalize="none" placeholder="At least 8 characters" />
            <Button title="Change password" loading={saving} onPress={resetPassword} />
          </>
        )}

        {view === 'parent' && selected && (
          <>
            <Text className="text-xl font-extrabold text-brand">Parent of {selected.name}</Text>
            <Field label="Parent name" value={parent.name} onChangeText={changeParent('name')} placeholder="e.g. Bilal Khan" />
            <Field label="Email" value={parent.email} onChangeText={changeParent('email')} keyboardType="email-address" autoCapitalize="none" placeholder="parent@example.com" />
            <Field label="Temporary password" value={parent.password} onChangeText={changeParent('password')} autoCapitalize="none" placeholder="At least 8 characters" />
            <Button title="Add parent" loading={saving} onPress={addParent} />
          </>
        )}

        {view === 'form' && (
          <>
            <Text className="text-xl font-extrabold text-brand">{selected ? 'Edit student' : 'Add student'}</Text>
            <Field label="Student name" value={name} onChangeText={setName} placeholder="e.g. Ahmed Khan" />
            <Field label="Roll number" value={rollNo} onChangeText={setRollNo} keyboardType="number-pad" placeholder="e.g. 1" />
            {!selected && <Field label="Joining date" value={joinedOn} onChangeText={setJoinedOn} placeholder="YYYY-MM-DD" />}
            <Button title={selected ? 'Save changes' : 'Add student'} loading={saving} onPress={saveStudent} />
          </>
        )}

        {open && <Toast toast={toast} onHide={hideToast} />}
      </BottomSheet>

      {!open && <Toast toast={toast} onHide={hideToast} />}

      <ConfirmModal
        visible={confirming}
        title="Delete student?"
        message={`This will permanently delete ${selected?.name} and all of their attendance records. This cannot be undone.`}
        confirmLabel="Delete"
        loading={deleting}
        onCancel={() => setConfirming(false)}
        onConfirm={deleteStudent}
      />

      <ConfirmModal
        visible={!!resetInfo}
        title="Password changed"
        message={resetInfo}
        icon="key-outline"
        danger={false}
        hideCancel
        confirmLabel="Done"
        onCancel={() => setResetInfo(null)}
        onConfirm={() => setResetInfo(null)}
      />
    </SafeAreaView>
  );
}