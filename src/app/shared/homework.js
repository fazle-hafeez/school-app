import { Ionicons } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import { CheckSheet, loadPhotos, STATUS, SubmitSheet } from '../../components/HomeworkSheets';
import OfflineEmpty from '../../components/OfflineEmpty';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { read, write } from '../../lib/attendanceStore';
import { isOffline } from '../../lib/network';
import { getProfile, supabase } from '../../lib/supabase';

function toDay(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-12-26" → "26 Dec 2026"
function niceDate(day) {
    const [y, m, d] = day.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
}

// Upload ka waqt, phone ke local time mein: "25 Dec 2026, 8:19 AM"
function niceTime(value) {
    const t = new Date(value);
    const hour = t.getHours() % 12 || 12;
    const minute = String(t.getMinutes()).padStart(2, '0');
    return `${niceDate(toDay(t))}, ${hour}:${minute} ${t.getHours() < 12 ? 'AM' : 'PM'}`;
}

function tomorrow() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toDay(d);
}

// Bheji hui photos: aik row mein 4, baqi ki ginti "+N"
function SubmittedPhotos({ paths, version, onPress }) {
    const [urls, setUrls] = useState({});
    const shown = paths.slice(0, 4);
    const more = paths.length - shown.length;

    useEffect(() => {
        let active = true;
        loadPhotos(shown).then((r) => active && setUrls(r)).catch(() => { });
        return () => { active = false; };
    }, [paths.join('|'), version]);

    return (
        <Pressable accessibilityRole="button" accessibilityLabel="View submitted photos" onPress={onPress} className="mt-3 flex-row gap-2">
            {[0, 1, 2, 3].map((i) => (
                <View key={i} className={`h-16 flex-1 overflow-hidden rounded-xl ${shown[i] ? 'bg-brand/10' : ''}`}>
                    {urls[shown[i]] && <Image source={{ uri: urls[shown[i]] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />}
                    {i === 3 && more > 0 && (
                        <View className="absolute inset-0 items-center justify-center bg-black/50">
                            <Text className="text-lg font-extrabold text-white">+{more}</Text>
                        </View>
                    )}
                </View>
            ))}
        </Pressable>
    );
}

export default function Homework() {
    const { height } = useWindowDimensions();
    const [user, setUser] = useState({ id: null, role: null });
    const [items, setItems] = useState([]);
    const [classes, setClasses] = useState([]);
    const [fetching, setFetching] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [offline, setOffline] = useState(false); // offline aur cache bhi nahi
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState(null); // null = naya homework
    const [oldPhoto, setOldPhoto] = useState(null); // pehle se lagi tasveer ka path
    const [classId, setClassId] = useState(null);
    const [dropdown, setDropdown] = useState(false);
    const [photo, setPhoto] = useState(null); // chuni hui tasveer
    const [photoUrls, setPhotoUrls] = useState({}); // { path: signed url }
    const [preview, setPreview] = useState(null); // full screen tasveer
    const [subject, setSubject] = useState('');
    const [title, setTitle] = useState('');
    const [details, setDetails] = useState('');
    const [dueDate, setDueDate] = useState(tomorrow());
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [toDelete, setToDelete] = useState(null); // jis homework ko delete karna hai
    const [deleting, setDeleting] = useState(false);

    const [studentId, setStudentId] = useState(null); // sirf student login par
    const [mine, setMine] = useState({}); // { homework_id: meri submission }
    const [submitting, setSubmitting] = useState(null);
    const [checking, setChecking] = useState(null);
    const [assigned, setAssigned] = useState([]);

    const showError = (message) => setToast({ type: 'error', message });
    const showSuccess = (message) => setToast({ type: 'success', message });
    const hideToast = () => setToast(null);

    const canAdd = user.role === 'principal' || user.role === 'teacher';

    // Kya ye homework teacher ke apne subject ka hai?
    const mySubject = (h) => assigned.some(
        (a) => a.class_id === h.class_id && a.subject.trim().toLowerCase() === (h.subject ?? '').trim().toLowerCase()
    );

    const { room } = useLocalSearchParams();
    // Saved data ho tab bhi skeleton 2 second dikhe
    const [splash, setSplash] = useState(true);
    useEffect(() => {
        const timer = setTimeout(() => setSplash(false), 2000);
        return () => clearTimeout(timer);
    }, []);

    // Class wise list sirf principal ke liye; teacher aur student ko seedha homework
    const showClasses = user.role === 'principal' && !room;
    // Sirf wo classes jin ko homework diya gaya hai, 6th, 7th, 8th ki tarteeb se
    const groups = Object.values(items.reduce((all, h) => {
        all[h.class_id] ??= { id: h.class_id, name: h.classes?.name ?? 'Class', count: 0 };
        all[h.class_id].count += 1;
        return all;
    }, {})).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const shown = showClasses ? groups : room ? items.filter((h) => h.class_id === room) : items;

    // Internet na ho to server ko kuch bheje baghair message dikhayen
    async function online() {
        if (await isOffline()) {
            setOpen(false); // khula modal band ho jaye
            showError('Internet connection required.');
            return false;
        }
        return true;
    }

    async function load() {
        let saved = null;
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user.id ?? read('lastUser', '');
            if (session) write('lastUser', userId);
            const key = `students:homework:${userId}`;

            // Pehle phone mein saved data dikhayen
            saved = read(key, null);
            if (saved) {
                setUser(saved.user);
                setAssigned(saved.assigned ?? []);
                setItems(saved.items);
                setClasses(saved.classes);
                setPhotoUrls(saved.photoUrls);
                setStudentId(saved.studentId);
                setMine(saved.mine);
                setFetching(false);
            }

            // Offline ho to server ko call hi nahi
            const noNet = await isOffline();
            setOffline(noNet && !saved);
            if (noNet) return;

            if (!session) throw new Error('Your session has ended. Please log in again.');
            const profile = await getProfile();
            const subs2 = await supabase.from('class_subjects').select('class_id, subject').eq('teacher_id', session.user.id);
            if (subs2.error) throw subs2.error;
            const [list, rooms] = await Promise.all([
                // Kis ko kya dikhega, ye database ki policy tay karti hai
                supabase.from('homework').select('id, subject, title, details, photo_path, due_date, created_at, created_by, class_id, classes(name)').order('due_date', { ascending: false }),
                supabase.from('classes').select('id, name, school_id, teacher_id').order('name'),
            ]);
            if (list.error || rooms.error) throw list.error || rooms.error;

            let urls = {};
            const paths = list.data.map((h) => h.photo_path).filter(Boolean);
            if (paths.length) {
                const { data } = await supabase.storage.from('homework').createSignedUrls(paths, 3600);
                urls = Object.fromEntries((data ?? []).map((f) => [f.path, f.signedUrl]));
            }

            const me = await supabase.from('students').select('id').eq('user_id', session.user.id).maybeSingle();
            if (me.error) throw me.error;
            let submissions = {};
            if (me.data) {
                const subs = await supabase.from('homework_submissions').select('*').eq('student_id', me.data.id);
                if (subs.error) throw subs.error;
                submissions = Object.fromEntries(subs.data.map((x) => [x.homework_id, x]));
            }

            const fresh = {
                user: { id: session.user.id, role: profile?.role },
                items: list.data,
                classes: profile?.role === 'teacher' ? rooms.data.filter((c) => subs2.data.some((a) => a.class_id === c.id)) : rooms.data,
                assigned: subs2.data,
                photoUrls: urls,
                studentId: me.data?.id ?? null,
                mine: submissions,
            };
            setUser(fresh.user);
            setItems(fresh.items);
            setClasses(fresh.classes);
            setAssigned(fresh.assigned);
            setPhotoUrls(fresh.photoUrls);
            setStudentId(fresh.studentId);
            setMine(fresh.mine);
            write(key, fresh);
        } catch (e) {
            if (!saved) showError(`Could not load homework: ${e.message}`);
        } finally {
            setFetching(false);
        }
    }

    useFocusEffect(
        useCallback(() => {
            load();
        }, [])
    );

    // Neeche kheenchne par dobara load
    async function refresh() {
        if (!(await online())) return;
        setRefreshing(true);
        await load(); // errors load() khud handle karta hai
        setRefreshing(false);
    }

    async function openForm(item) {
        if (!(await online())) return;
        setEditing(item ?? null);
        setClassId(item?.class_id ?? (classes.some((c) => c.id === room) ? room : classes.length === 1 ? classes[0].id : null));
        setSubject(item?.subject ?? '');
        setTitle(item?.title ?? '');
        setDetails(item?.details ?? '');
        setDueDate(item?.due_date ?? tomorrow());
        setOldPhoto(item?.photo_path ?? null);
        setPhoto(null);
        setDropdown(false);
        setOpen(true);
    }

    async function pickPhoto(fromCamera) {
        try {
            if (fromCamera) {
                const permission = await ImagePicker.requestCameraPermissionsAsync();
                if (!permission.granted) return showError('Camera access is off. Allow it in your phone settings to take a photo.');
            }
            const launch = fromCamera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
            const result = await launch({ mediaTypes: ['images'], quality: 0.5 });
            if (!result.canceled) setPhoto(result.assets[0]);
        } catch (e) {
            showError(`Could not get the photo: ${e.message}`);
        }
    }

    async function uploadPhoto(roomId) {
        const image = await ImageManipulator.manipulate(photo.uri).renderAsync();
        const jpg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
        const base64 = await FileSystem.readAsStringAsync(jpg.uri, {
            encoding: FileSystem.EncodingType.Base64,
        });
        const body = decode(base64);
        if (!body.byteLength) throw new Error('Photo is empty.');

        const path = `${roomId}/${Date.now()}.jpg`;
        const { error } = await supabase.storage.from('homework').upload(path, body, { contentType: 'image/jpeg' });
        if (error) throw error;
        return path;
    }

    async function save() {
        const room = classes.find((c) => c.id === classId);
        if (!room) return showError('No class selected. Please choose a class for this homework.');
        if (!subject.trim()) return showError('Subject is missing. Please enter it, e.g. Math.');
        if (!title.trim()) return showError('Title is missing. Please give the homework a short title.');
        const [y, m, d] = dueDate.split('-').map(Number);
        const dateChanged = dueDate !== editing?.due_date; // purani date waisi hi reh sakti hai
        if (toDay(new Date(y, m - 1, d)) !== dueDate || (dateChanged && dueDate < toDay(new Date()))) {
            return showError('Invalid last date. Use YYYY-MM-DD and pick today or a later day.');
        }
        if (!(await online())) return;
        setSaving(true);
        try {
            const uploaded = photo ? await uploadPhoto(room.id) : null;
            const photoPath = uploaded ?? oldPhoto;
            const values = {
                class_id: room.id,
                school_id: room.school_id,
                subject: subject.trim(),
                title: title.trim(),
                details: details.trim() || null,
                photo_path: photoPath,
                due_date: dueDate,
            };
            const { error } = editing
                ? await supabase.from('homework').update(values).eq('id', editing.id).select('id').single()
                : await supabase.from('homework').insert(values);
            if (error) {
                if (uploaded) await supabase.storage.from('homework').remove([uploaded]);
                throw error;
            }
            // Badli ya hatai hui purani tasveer storage se bhi delete
            if (editing?.photo_path && editing.photo_path !== photoPath) {
                await supabase.storage.from('homework').remove([editing.photo_path]);
            }
            setOpen(false);
            await load();
            showSuccess(editing ? 'Your changes to the homework have been saved.' : `Homework added for ${room.name}.`);
        } catch (e) {
            showError(`Could not save the homework: ${e.message}`);
        } finally {
            setSaving(false);
        }
    }

    async function deleteHomework() {
        if (!(await online())) return setToDelete(null);
        setDeleting(true);
        try {
            // Photos hatane se pehle permission check: kuch badle baghair update,
            // taake trigger aur update policy rok sakein
            const check = await supabase.from('homework').update({ title: toDelete.title }).eq('id', toDelete.id).select('id').single();
            if (check.error) throw check.error;

            // Bachon ki photos homework delete hone se PEHLE hatani hain, baad mein policy ijazat nahi deti
            const subs = await supabase.from('homework_submissions').select('photo_paths').eq('homework_id', toDelete.id);
            if (subs.error) throw subs.error;
            const files = subs.data.flatMap((x) => x.photo_paths);
            if (files.length) {
                const removed = await supabase.storage.from('submissions').remove(files);
                if (removed.error) throw removed.error;
            }
            const { error } = await supabase.from('homework').delete().eq('id', toDelete.id).select('id').single();
            if (error) throw error;
            if (toDelete.photo_path) await supabase.storage.from('homework').remove([toDelete.photo_path]);
            await load();
            showSuccess('Homework has been deleted.');
        } catch (e) {
            showError(`Could not delete the homework: ${e.message}`);
        } finally {
            setDeleting(false);
            setToDelete(null);
        }
    }

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <ScreenHeader title={room ? items.find((h) => h.class_id === room)?.classes?.name ?? 'Homework' : 'Homework'} />

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-page">
                <FlatList
                    data={splash ? [] : shown}
                    keyExtractor={(item) => item.id}
                    contentContainerClassName="gap-3 p-5 pb-28"
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#0B2E26']} tintColor="#0B2E26" />
                    }
                    ListEmptyComponent={fetching || splash ? (
                        <Skeleton rows={8} />
                    ) : offline ? <OfflineEmpty /> : (
                        <View className="items-center px-6 py-16">
                            <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/90">
                                <Ionicons name="book" size={40} color="#0B2E26" />
                            </View>
                            <Text className="mt-5 text-xl font-extrabold text-brand">No homework yet</Text>
                            <Text className="mt-2 text-center text-muted">
                                {canAdd ? 'Tap the + button to add the first homework.' : 'New homework will appear here.'}
                            </Text>
                        </View>
                    )}
                    renderItem={({ item }) => showClasses ? (
                        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/shared/homework', params: { room: item.id } })} className="flex-row items-center gap-3 rounded-3xl bg-white p-4 active:opacity-70">
                            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime/90">
                                <Ionicons name="school" size={22} color="#0B2E26" />
                            </View>
                            <View className="flex-1">
                                <Text className="text-base font-bold text-brand">{item.name}</Text>
                                <Text className="text-xs text-muted">{item.count} homework</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color="#0B2E26" />
                        </Pressable>
                    ) : (
                        <View className="rounded-3xl bg-white p-4">
                            <View className="flex-row items-start gap-3">
                                <View className="h-12 w-12 items-center justify-center rounded-2xl bg-peach">
                                    <Ionicons name="book" size={22} color="#B45309" />
                                </View>
                                <View className="flex-1">
                                    <Text className="text-xs font-bold text-muted">{[item.classes?.name, item.subject].filter(Boolean).join(' · ')}</Text>
                                    <Text className="text-base font-bold text-brand">{item.title}</Text>
                                </View>
                                {(user.role === 'principal' || (user.role === 'teacher' && item.created_by === user.id && mySubject(item))) && (
                                    <View className="flex-row">
                                        <Pressable accessibilityRole="button" accessibilityLabel="Edit homework" onPress={() => openForm(item)} className="h-11 w-11 items-center justify-center active:opacity-60">
                                            <Ionicons name="create-outline" size={20} color="#0B2E26" />
                                        </Pressable>
                                        <Pressable accessibilityRole="button" accessibilityLabel="Delete homework" onPress={async () => (await online()) && setToDelete(item)} className="h-11 w-11 items-center justify-center active:opacity-60">
                                            <Ionicons name="trash-outline" size={20} color="#B91C1C" />
                                        </Pressable>
                                    </View>
                                )}
                            </View>
                            {item.details ? <Text className="mt-2 text-brand">{item.details}</Text> : null}
                            {photoUrls[item.photo_path] ? (
                                <Pressable accessibilityRole="button" accessibilityLabel="View photo" onPress={() => setPreview(photoUrls[item.photo_path])} className="mt-3 overflow-hidden rounded-2xl">
                                    <Image source={{ uri: photoUrls[item.photo_path] }} style={{ width: '100%', height: 160 }} resizeMode="cover" />
                                </Pressable>
                            ) : null}
                            <View className="mt-3 flex-row items-center gap-1.5">
                                <Ionicons name="time-outline" size={16} color="#4F625C" />
                                <Text className="text-xs text-muted">Uploaded: {niceTime(item.created_at)}</Text>
                            </View>
                            <View className="mt-1 flex-row items-center gap-1.5">
                                <Ionicons name="calendar-outline" size={16} color="#B45309" />
                                <Text className="text-xs font-semibold text-muted">Last date: {niceDate(item.due_date)}</Text>
                            </View>
                            {studentId && mine[item.id]?.photo_paths?.length > 0 && (
                                <SubmittedPhotos paths={mine[item.id].photo_paths} version={items} onPress={() => setSubmitting(item)} />
                            )}
                            {studentId && (
                                <Pressable accessibilityRole="button" onPress={() => setSubmitting(item)} className="mt-3 min-h-[44px] items-center justify-center rounded-xl bg-lime/50 active:opacity-70">
                                    <Text className="font-bold text-brand">{mine[item.id] ? `${STATUS[mine[item.id].status]} · View` : 'Submit homework'}</Text>
                                </Pressable>
                            )}
                            {(user.role === 'principal' || (user.role === 'teacher' && mySubject(item))) && (
                                <Pressable accessibilityRole="button" onPress={() => setChecking(item)} className="mt-3 min-h-[44px] items-center justify-center rounded-xl bg-lime/50 active:opacity-70">
                                    <Text className="font-bold text-brand">View submissions</Text>
                                </Pressable>
                            )}
                        </View>
                    )}
                />

                {canAdd && !fetching && !splash && (
                    <Pressable accessibilityRole="button" accessibilityLabel="Add homework" onPress={() => openForm()} className="absolute bottom-6 right-6 h-16 w-16 items-center justify-center rounded-full bg-brand active:opacity-80">
                        <Ionicons name="add" size={32} color="#C8F560" />
                    </Pressable>
                )}
            </View>

            <BottomSheet visible={open} onClose={() => setOpen(false)}>
                <Text className="text-xl font-extrabold text-brand">{editing ? 'Edit homework' : 'Add homework'}</Text>
                <ScrollView nestedScrollEnabled style={{ maxHeight: height * 0.55 }} contentContainerClassName="gap-3" keyboardShouldPersistTaps="handled">
                    <Text className="font-semibold text-brand">Class</Text>
                    <Pressable accessibilityRole="button" onPress={() => setDropdown(!dropdown)} className="min-h-[52px] flex-row items-center justify-between rounded-xl border border-brand/10 bg-white px-4">
                        <Text className="text-brand">{classes.find((c) => c.id === classId)?.name ?? 'Select class'}</Text>
                        <Ionicons name={dropdown ? 'chevron-up' : 'chevron-down'} size={20} color="#4F625C" />
                    </Pressable>

                    {dropdown && (
                        <View className="rounded-xl border border-brand/10 bg-white p-2">
                            <ScrollView className="max-h-48" keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                                {classes.map((c) => (
                                    <Pressable
                                        key={c.id}
                                        accessibilityRole="button"
                                        onPress={() => {
                                            setClassId(c.id);
                                            setDropdown(false);
                                            if (user.role === 'teacher') setSubject('');
                                        }}
                                        className={`min-h-[44px] flex-row items-center justify-between rounded-lg px-3 ${classId === c.id ? 'bg-lime/50' : ''}`}
                                    >
                                        <Text className="text-brand">{c.name}</Text>
                                        {classId === c.id && <Ionicons name="checkmark" size={18} color="#0B2E26" />}
                                    </Pressable>
                                ))}
                                {classes.length === 0 && <Text className="p-3 text-muted">No class assigned yet.</Text>}
                            </ScrollView>
                        </View>
                    )}

                    {user.role === 'teacher' ? (
                        <View className="flex-row flex-wrap gap-2">
                            {assigned.filter((a) => a.class_id === classId).map((a) => (
                                <Pressable key={a.subject} accessibilityRole="button" onPress={() => setSubject(a.subject)} className={`h-11 justify-center rounded-full px-4 ${subject === a.subject ? 'bg-lime' : 'bg-white'}`}>
                                    <Text className="font-bold text-brand">{a.subject}</Text>
                                </Pressable>
                            ))}
                        </View>
                    ) : (
                        <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="Enter subject" />
                    )}
                    <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Math exercise 5" />
                    <Text className="font-semibold text-brand">Photo (optional)</Text>
                    {photo || oldPhoto ? (
                        <View>
                            <Image source={{ uri: photo?.uri ?? photoUrls[oldPhoto] }} style={{ width: '100%', height: 140, borderRadius: 16 }} resizeMode="cover" />
                            <Pressable
                                accessibilityRole="button"
                                onPress={() => {
                                    setPhoto(null);
                                    setOldPhoto(null);
                                }}
                                className="min-h-[44px] items-center justify-center">
                                <Text className="font-semibold text-red-700">Remove photo</Text>
                            </Pressable>
                        </View>
                    ) : (
                        <View className="flex-row gap-3">
                            {[
                                { icon: 'camera', label: 'Camera', camera: true },
                                { icon: 'images', label: 'Gallery', camera: false },
                            ].map((b) => (
                                <Pressable key={b.label} accessibilityRole="button" onPress={() => pickPhoto(b.camera)} className="min-h-[52px] flex-1 flex-row items-center justify-center gap-2 rounded-xl border border-brand/10 bg-white">
                                    <Ionicons name={b.icon} size={20} color="#0B2E26" />
                                    <Text className="font-semibold text-brand">{b.label}</Text>
                                </Pressable>
                            ))}
                        </View>
                    )}
                    <Text className="font-semibold text-brand">Details (optional)</Text>
                    <TextInput
                        accessibilityLabel="Homework details"
                        value={details}
                        onChangeText={setDetails}
                        multiline
                        textAlignVertical="top"
                        placeholder="Write the homework here"
                        placeholderTextColor="#8A9B95"
                        className="min-h-[96px] rounded-xl border border-brand/10 bg-white px-4 py-3 text-brand"
                    />
                    <Field label="Last date" value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" />
                </ScrollView>
                <Button title={editing ? 'Save changes' : 'Add homework'} loading={saving} onPress={save} />
                {open && <Toast toast={toast} onHide={hideToast} />}
            </BottomSheet>

            {!open && <Toast toast={toast} onHide={hideToast} />}

            <SubmitSheet
                homework={submitting}
                studentId={studentId}
                submission={mine[submitting?.id]}
                onClose={() => setSubmitting(null)}
                onDone={async (message) => {
                    setSubmitting(null);
                    await load();
                    showSuccess(message);
                }}
            />
            <CheckSheet homework={checking} onClose={() => setChecking(null)} />

            <ConfirmModal
                visible={!!toDelete}
                title="Delete homework?"
                message={`"${toDelete?.title}", its photo and all student submissions will be permanently deleted.`}
                confirmLabel="Delete"
                loading={deleting}
                onCancel={() => setToDelete(null)}
                onConfirm={deleteHomework}
            />

            <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setPreview(null)} style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>
                    {preview && <Image source={{ uri: preview }} style={{ width: '100%', height: '85%' }} resizeMode="contain" />}
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
}