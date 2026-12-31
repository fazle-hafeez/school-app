import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import OfflineEmpty from '../../components/OfflineEmpty';
import ReasonInput from '../../components/ReasonInput';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { read, write } from '../../lib/attendanceStore';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { fetchCalendar, offReason } from '../../lib/schoolCalendar';
import { supabase } from '../../lib/supabase';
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

// Gets the real error message from an edge function
async function errorText(e) {
    const body = await e.context?.json?.().catch(() => null);
    return friendlyError(body?.error ?? e.message);
}

function Action({ icon, label, onPress, danger }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[52px] flex-row items-center gap-4 rounded-2xl bg-white px-4 active:opacity-60">
            <Ionicons name={icon} size={22} color={danger ? '#B91C1C' : '#0B2E26'} />
            <Text className={`text-base font-semibold ${danger ? 'text-red-700' : 'text-brand'}`}>{label}</Text>
        </Pressable>
    );
}

function Avatar({ teacher }) {
    const [broken, setBroken] = useState(false);
    if (teacher.avatar_url && !broken) {
        return <Image source={{ uri: teacher.avatar_url }} onError={() => setBroken(true)} style={{ width: 48, height: 48, borderRadius: 24 }} />;
    }
    return (
        <View className="h-12 w-12 items-center justify-center rounded-full bg-[#0F3D99]">
            <Text className="text-lg font-extrabold text-white">{(teacher.full_name ?? '?').charAt(0).toUpperCase()}</Text>
        </View>
    );
}

export default function Teachers() {
    const { date: dateParam } = useLocalSearchParams();
    const date = dateParam || toDay(new Date());
    const isToday = date === toDay(new Date());

    const [marks, setMarks] = useState(null); // null = attendance not loaded yet
    const [reasons, setReasons] = useState({}); // reason for leave
    const [reason, setReason] = useState('');
    const [teachers, setTeachers] = useState([]);
    const [search, setSearch] = useState('');
    const [classes, setClasses] = useState([]);
    const [fetching, setFetching] = useState(true);
    const [offline, setOffline] = useState(false); // offline with no cache
    const [open, setOpen] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [classId, setClassId] = useState(null);
    const [classSearch, setClassSearch] = useState('');
    const [dropdown, setDropdown] = useState(false);
    const [saving, setSaving] = useState(false);
    const [selected, setSelected] = useState(null); // null = new teacher
    const [view, setView] = useState('form'); // 'actions' | 'leave' | 'form'
    const [toast, setToast] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [newPassword, setNewPassword] = useState('');
    const [loginEmail, setLoginEmail] = useState('');
    const [resetInfo, setResetInfo] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    const reconnected = useReconnect(); // load again when back online

    const [calendar, setCalendar] = useState(null);
    // Name of the holiday or weekly day off for this date; null on a school day
    const holiday = offReason(calendar, date);
    const holidayText = (reasonOff) => `${reasonOff}: you cannot mark attendance ${isToday ? 'today' : 'on this date'}.`;

    const showError = (message) => setToast({ type: 'error', message });
    const showSuccess = (message) => setToast({ type: 'success', message });
    const hideToast = () => setToast(null);

    // Each user has a separate cache key
    async function cacheKey() {
        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user.id ?? read('lastUser', '');
        if (session) write('lastUser', userId);
        return `students:teachers:${userId}`;
    }

    // Without internet, show a message and send nothing to the server
    async function online() {
        if (await isOffline()) {
            setOpen(false); // close the open modal
            showError('Internet connection required.');
            return false;
        }
        return true;
    }

    async function load() {
        const key = await cacheKey();

        // Show data saved on the phone first
        const saved = read(key, null);
        if (saved) {
            setTeachers(saved.teachers);
            setClasses(saved.classes);
            setFetching(false);
        }
        const day = read(`${key}:${date}`, null);
        if (day) {
            setMarks(day.marks);
            setReasons(day.reasons);
        }

        // Do not call the server when offline
        const noNet = await isOffline();
        setOffline(noNet && !saved);
        if (noNet) return setFetching(false);

        const [list, rooms] = await Promise.all([
            supabase.from('profiles').select('id, full_name, avatar_url').eq('role', 'teacher').order('full_name'),
            supabase.from('classes').select('id, name, teacher_id').order('name'),
        ]);
        setFetching(false);
        const error = list.error || rooms.error;
        if (error) return saved ? undefined : showError(friendlyError(error));
        setTeachers(list.data);
        setClasses(rooms.data);
        write(key, { teachers: list.data, classes: rooms.data });

        const attendance = await supabase.from('teacher_attendance').select('teacher_id, status, reason').eq('date', date);
        if (attendance.error) return day ? undefined : showError(friendlyError(attendance.error));
        const nextMarks = Object.fromEntries(attendance.data.map((r) => [r.teacher_id, r.status]));
        const nextReasons = Object.fromEntries(attendance.data.map((r) => [r.teacher_id, r.reason ?? '']));
        setMarks(nextMarks);
        setReasons(nextReasons);
        write(`${key}:${date}`, { marks: nextMarks, reasons: nextReasons });
    }

    async function mark(ids, status, note = '') {
        if (!(await online())) return;
        // Check again, the holiday may have been added after this screen opened
        const latest = await fetchCalendar().catch(() => calendar);
        const reasonOff = offReason(latest, date);
        if (reasonOff) {
            setCalendar(latest);
            setOpen(false);
            return showError(holidayText(reasonOff));
        }
        const before = marks;
        const beforeReasons = reasons;
        setOpen(false);
        setMarks((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, status])) }));
        setReasons((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, note])) }));
        const rows = ids.map((id) => ({ teacher_id: id, date, status, reason: note || null }));
        const { error } = await supabase.from('teacher_attendance').upsert(rows, { onConflict: 'teacher_id,date' });
        if (error) {
            // Restore the old status if saving failed
            setMarks((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, before[id]])) }));
            setReasons((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, beforeReasons[id] ?? ''])) }));
            return showError(`Attendance was not saved: ${friendlyError(error)}`);
        }
        // Also keep the new status for offline viewing
        write(`${await cacheKey()}:${date}`, {
            marks: { ...before, ...Object.fromEntries(ids.map((id) => [id, status])) },
            reasons: { ...beforeReasons, ...Object.fromEntries(ids.map((id) => [id, note])) },
        });
    }

    useEffect(() => {
        setMarks(null);
    }, [date]);

    useEffect(() => {
        fetchCalendar().then(setCalendar).catch(() => { });
        load().catch((e) => {
            setFetching(false);
            showError(friendlyError(e));
        });
    }, [date, reconnected]);

    async function refresh() {
        if (!(await online())) return;
        setRefreshing(true);
        try {
            await load();
        } catch (e) {
            showError(friendlyError(e));
        } finally {
            setRefreshing(false);
        }
    }

    async function openForm(teacher) {
        if (!(await online())) return;
        setSelected(teacher ?? null);
        setName(teacher?.full_name ?? '');
        setEmail('');
        setPassword('');
        setClassId(classes.find((c) => c.teacher_id === teacher?.id)?.id ?? null);
        setClassSearch('');
        setDropdown(false);
        setView('form');
        setOpen(true);
    }

    function openActions(teacher) {
        setSelected(teacher);
        setView('actions');
        setOpen(true);
    }

    async function manage(body) {
        const { data, error } = await supabase.functions.invoke('manage-teacher', { body });
        if (error) throw error;
        if (data.error) throw new Error(data.error);
        await load();
    }

    async function saveTeacher() {
        if (!name.trim()) return showError("Teacher name is missing. Please enter the teacher's full name.");
        if (!(await online())) return;
        setSaving(true);
        try {
            await manage({ action: 'update', id: selected.id, name: name.trim(), classId });
            setOpen(false);
            showSuccess(`Changes to ${name.trim()}'s details have been saved.`);
        } catch (e) {
            showError(`Could not save changes: ${await errorText(e)}`);
        } finally {
            setSaving(false);
        }
    }

    // Close the sheet first, then open the modal
    async function askDelete() {
        if (!(await online())) return;
        setOpen(false);
        setTimeout(() => setConfirming(true), 350);
    }

    async function deleteTeacher() {
        if (!(await online())) return setConfirming(false);
        setDeleting(true);
        try {
            await manage({ action: 'delete', id: selected.id });
            showSuccess(`${selected.full_name}'s account has been deleted.`);
        } catch (e) {
            showError(`Could not delete ${selected.full_name}: ${await errorText(e)}`);
        } finally {
            setDeleting(false);
            setConfirming(false);
        }
    }

    async function callReset(body) {
        const { data, error } = await supabase.functions.invoke('reset-student-password', { body });
        if (error) throw error;
        return data;
    }

    async function openPassword(teacher) {
        if (!(await online())) return;
        setNewPassword('');
        setLoginEmail('');
        setView('password');
        try {
            const data = await callReset({ teacherId: teacher.id });
            setLoginEmail(data.email);
        } catch (e) {
            showError(`Could not load the email: ${await errorText(e)}`);
        }
    }

    async function resetPassword() {
        if (newPassword.length < 8) return showError('Password is too short. Use at least 8 characters.');
        if (!(await online())) return;
        setSaving(true);
        try {
            const data = await callReset({ teacherId: selected.id, password: newPassword });
            setOpen(false);
            const info = `Login: ${data.email}\nNew password: ${newPassword}`;
            setTimeout(() => setResetInfo(info), 350);
        } catch (e) {
            showError(`Could not reset the password: ${await errorText(e)}`);
        } finally {
            setSaving(false);
        }
    }

    async function addTeacher() {
        if (!name.trim()) return showError("Teacher name is missing. Please enter the teacher's full name.");
        if (!email.trim()) return showError('Email is missing. The teacher needs it to sign in.');
        if (password.length < 8) return showError('Password is too short. Use at least 8 characters.');
        if (!(await online())) return;
        setSaving(true);
        try {
            const { data, error } = await supabase.functions.invoke('create-teacher', {
                body: { name: name.trim(), email: email.trim(), password, classId },
            });
            if (error) throw error;
            if (data.error) throw new Error(data.error);
            await load();
            setOpen(false);
            if (data.warning) showError(data.warning);
            else showSuccess(`${name.trim()} has been added and can now sign in with this email.`);
        } catch (e) {
            showError(`Could not add the teacher: ${await errorText(e)}`);
        } finally {
            setSaving(false);
        }
    }

    const classNames = (teacherId) => classes.filter((c) => c.teacher_id === teacherId).map((c) => c.name).join(', ');

    const unmarked = marks ? teachers.filter((t) => !marks[t.id]) : [];

    const query = search.trim().toLowerCase();
    const shown = teachers.filter(
        (t) =>
            (t.full_name ?? '').toLowerCase().includes(query) ||
            classNames(t.id).toLowerCase().includes(query)
    );

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <ScreenHeader title={isToday ? 'Teachers' : `Teachers · ${date}`} />

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-page">
                {holiday ? (
                    <View accessibilityRole="alert" className="mx-5 mt-5 flex-row items-center gap-3 rounded-2xl bg-red-100 p-4">
                        <Ionicons name="sunny-outline" size={24} color="#B91C1C" />
                        <Text className="flex-1 font-bold text-red-700">{holidayText(holiday)}</Text>
                    </View>
                ) : null}

                {teachers.length > 0 && (
                    <View className="gap-3 px-5 pt-5">
                        <TextInput
                            accessibilityLabel="Search teachers"
                            value={search}
                            onChangeText={setSearch}
                            placeholder="Search by name or class"
                            placeholderTextColor="#8A9B95"
                            className="rounded-xl border border-brand/10 bg-white px-4 py-3 text-brand"
                        />
                        <View className="flex-row items-center justify-between">
                            <Text className="text-lg font-extrabold text-brand">Teachers ({shown.length})</Text>
                            {!holiday && unmarked.length > 0 && (
                                <Pressable accessibilityRole="button" onPress={() => mark(unmarked.map((t) => t.id), 'present')} className="min-h-[44px] justify-center rounded-full bg-lime px-4">
                                    <Text className="text-xs font-bold text-darkBlue">Mark remaining present</Text>
                                </Pressable>
                            )}
                        </View>
                    </View>
                )}

                <FlatList
                    data={shown}
                    keyboardShouldPersistTaps="handled"
                    keyExtractor={(item) => item.id}
                    contentContainerClassName="gap-3 p-5 pb-28"
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={refresh}
                            colors={['#0B2E26']}
                            tintColor="#0B2E26"
                        />
                    }
                    ListEmptyComponent={fetching ? (
                        <Skeleton rows={8} />
                    ) : offline ? (
                        <OfflineEmpty />
                    ) : (
                        <View className="items-center px-6 py-16">
                            <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/40">
                                <Ionicons name="people" size={40} color="#0B2E26" />
                            </View>
                            <Text className="mt-5 text-xl font-extrabold text-brand">No teachers yet</Text>
                            <Text className="mt-2 text-center text-muted">Tap the + button to add the first teacher.</Text>
                        </View>
                    )}
                    renderItem={({ item }) => {
                        const status = holiday ? null : marks?.[item.id];
                        const note = status === 'leave' ? reasons[item.id] : '';
                        return (
                            <Pressable accessibilityRole="button" onPress={() => openActions(item)} className="rounded-3xl bg-white p-4 active:opacity-70">
                                <View className="flex-row items-center gap-3">
                                    <Avatar teacher={item} />
                                    <View className="flex-1">
                                        <Text numberOfLines={1} className="text-base font-bold capitalize text-brand">{item.full_name}</Text>
                                        <Text className="text-xs text-muted">{classNames(item.id) || 'No class assigned'}</Text>
                                    </View>
                                    {(holiday || marks) && (
                                        <View className={`rounded-full px-3 py-1 ${status ? BADGE[status][0] : 'bg-slate-100'}`}>
                                            <Text className={`text-xs font-bold capitalize ${status ? BADGE[status][1] : 'text-slate-500'}`}>{status ?? (holiday ? 'Holiday' : 'Not marked')}</Text>
                                        </View>
                                    )}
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

                {!fetching && (
                    <Pressable accessibilityRole="button" accessibilityLabel="Add teacher" onPress={() => openForm()} className="absolute bottom-6 right-6 h-16 w-16 items-center justify-center rounded-full bg-brand active:opacity-80">
                        <Ionicons name="add" size={32} color="lime" />
                    </Pressable>
                )}
            </View>

            <BottomSheet visible={open} onClose={() => setOpen(false)}>
                {view === 'actions' && selected && (
                    <>
                        <Text className="text-xl font-extrabold capitalize text-brand">{selected.full_name}</Text>
                        {holiday ? (
                            <View className="flex-row items-center gap-3 rounded-2xl bg-red-100 px-4 py-3">
                                <Ionicons name="sunny-outline" size={20} color="#B91C1C" />
                                <Text className="flex-1 text-sm font-semibold text-red-700">{holidayText(holiday)}</Text>
                            </View>
                        ) : marks && (
                            <>
                                <Action icon={ICONS.present} label="Mark present" onPress={() => mark([selected.id], 'present')} />
                                <Action icon={ICONS.absent} label="Mark absent" onPress={() => mark([selected.id], 'absent')} />
                                <Action icon={ICONS.leave} label="Mark leave" onPress={async () => {
                                    if (!(await online())) return;
                                    setReason(reasons[selected.id] ?? '');
                                    setView('leave');
                                }} />
                            </>
                        )}
                        <Action icon="key-outline" label="Reset password" onPress={() => openPassword(selected)} />
                        <Action
                            icon="book-outline"
                            label="Classes & subjects"
                            onPress={async () => {
                                if (!(await online())) return;
                                setOpen(false);
                                router.push({ pathname: '/principal/teacher-subjects', params: { id: selected.id, name: selected.full_name } });
                            }}
                        />
                        <Action icon="create-outline" label="Edit teacher" onPress={() => openForm(selected)} />
                        <Action icon="trash-outline" label="Delete teacher" danger onPress={askDelete} />
                    </>
                )}

                {view === 'leave' && selected && (
                    <>
                        <Text className="text-xl font-extrabold capitalize text-brand">Leave for {selected.full_name}</Text>
                        <ReasonInput value={reason} onChangeText={setReason} />
                        <Button title="Save leave" onPress={() => mark([selected.id], 'leave', reason.trim())} />
                    </>
                )}

                {view === 'password' && selected && (
                    <>
                        <Text className="text-xl font-extrabold text-brand">New password for {selected.full_name}</Text>
                        <Text className="font-semibold text-brand">Email</Text>
                        <View accessibilityState={{ disabled: true }} className="min-h-[52px] justify-center rounded-xl border border-brand/10 bg-brand/10 px-4">
                            <Text selectable className="text-muted">{loginEmail || 'Loading...'}</Text>
                        </View>
                        <Field label="New password" value={newPassword} onChangeText={setNewPassword} autoCapitalize="none" placeholder="At least 8 characters" />
                        <Button title="Change password" loading={saving} onPress={resetPassword} />
                    </>
                )}

                {view === 'form' && (
                    <>
                        <Text className="text-xl font-extrabold text-brand">{selected ? 'Edit teacher' : 'Add teacher'}</Text>
                        <Field label="Teacher name" value={name} onChangeText={setName} placeholder="e.g. Sara Ali" />
                        {!selected && (
                            <>
                                <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="teacher@example.com" />
                                <Field label="Temporary password" value={password} onChangeText={setPassword} autoCapitalize="none" placeholder="At least 8 characters" />
                            </>
                        )}

                        <Text className="font-semibold text-brand">Class (optional)</Text>
                        <Pressable accessibilityRole="button" onPress={() => setDropdown(!dropdown)} className="min-h-[52px] flex-row items-center justify-between rounded-xl border border-brand/10 bg-white px-4">
                            <Text className="text-brand">{classes.find((c) => c.id === classId)?.name ?? 'Select class'}</Text>
                            <Ionicons name={dropdown ? 'chevron-up' : 'chevron-down'} size={20} color="#4F625C" />
                        </Pressable>

                        {dropdown && (
                            <View className="gap-2 rounded-xl border border-brand/10 bg-white p-2">
                                <TextInput
                                    accessibilityLabel="Search class"
                                    value={classSearch}
                                    onChangeText={setClassSearch}
                                    placeholder="Search class"
                                    placeholderTextColor="#8A9B95"
                                    className="rounded-lg bg-page px-3 py-2 text-brand"
                                />
                                <ScrollView className="max-h-48" keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                                    {[{ id: null, name: 'No class' }, ...classes]
                                        .filter((c) => c.name.toLowerCase().includes(classSearch.trim().toLowerCase()))
                                        .map((c) => {
                                            const taken = !!c.teacher_id && c.teacher_id !== selected?.id;
                                            return (
                                                <Pressable
                                                    key={c.id ?? 'none'}
                                                    accessibilityRole="button"
                                                    disabled={taken}
                                                    onPress={() => {
                                                        setClassId(c.id);
                                                        setDropdown(false);
                                                        setClassSearch('');
                                                    }}
                                                    className={`min-h-[44px] flex-row items-center justify-between rounded-lg px-3 ${classId === c.id ? 'bg-lime/50' : ''}`}
                                                >
                                                    <Text className={taken ? 'text-muted' : 'text-brand'}>{c.name}</Text>
                                                    {taken ? <Text className="text-xs text-muted">Assigned</Text> : null}
                                                </Pressable>
                                            );
                                        })}
                                </ScrollView>
                            </View>
                        )}

                        <Button title={selected ? 'Save changes' : 'Add teacher'} loading={saving} onPress={selected ? saveTeacher : addTeacher} />
                    </>
                )}

                {open && <Toast toast={toast} onHide={hideToast} />}
            </BottomSheet>

            {!open && <Toast toast={toast} onHide={hideToast} />}

            <ConfirmModal
                visible={confirming}
                title="Delete teacher?"
                message={`${selected?.full_name}'s account and their own attendance records will be permanently deleted. Student attendance will be kept.`}
                confirmLabel="Delete"
                loading={deleting}
                onCancel={() => setConfirming(false)}
                onConfirm={deleteTeacher}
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