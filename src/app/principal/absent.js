import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { AppState, FlatList, Linking, Platform, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import OfflineEmpty from '../../components/OfflineEmpty';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { dateLabel, fmt } from '../../lib/attendance';
import { read, write } from '../../lib/attendanceStore';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

// Parent ko message is zaban mein jata hai. Nayi zaban yahan add karein.
const LANGUAGES = {
    en: { label: 'English', subject: 'School absence', text: (n, d) => `Dear parent, ${n} was absent from school on ${d}. Please contact the school if you have any questions.` },
    ur: { label: 'اردو', subject: 'اسکول سے غیر حاضری', text: (n, d) => `محترم والدین، ${n} ${d} کو اسکول سے غیر حاضر رہے۔ کسی بھی سوال کے لیے اسکول سے رابطہ کریں۔` },
    ar: { label: 'العربية', subject: 'غياب عن المدرسة', text: (n, d) => `ولي الأمر الكريم، تغيّب ${n} عن المدرسة بتاريخ ${d}. يرجى التواصل مع المدرسة إذا كان لديكم أي استفسار.` },
    hi: { label: 'हिन्दी', subject: 'स्कूल से अनुपस्थिति', text: (n, d) => `प्रिय अभिभावक, ${n} ${d} को स्कूल में अनुपस्थित रहे। किसी भी प्रश्न के लिए स्कूल से संपर्क करें।` },
    es: { label: 'Español', subject: 'Ausencia escolar', text: (n, d) => `Estimado padre o madre: ${n} no asistió a la escuela el ${d}. Si tiene alguna pregunta, comuníquese con la escuela.` },
    fr: { label: 'Français', subject: 'Absence scolaire', text: (n, d) => `Chers parents, ${n} était absent(e) de l'école le ${d}. Pour toute question, veuillez contacter l'école.` },
};

// Supabase aik dafa mein 1000 rows tak deta hai, is liye hisson mein laate hain
async function fetchAll(query) {
    const rows = [];
    for (let start = 0; ; start += 1000) {
        const { data, error } = await query().range(start, start + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) return rows;
    }
}

// Principal ko sab classes (null), teacher ko sirf apni
async function fetchMyClassIds(userId) {
    const me = await supabase.from('profiles').select('role').eq('id', userId).single();
    if (me.error) throw me.error;
    if (me.data.role === 'principal') return null;

    const { data, error } = await supabase.from('classes').select('id').eq('teacher_id', userId);
    if (error) throw error;
    return data.map((c) => c.id);
}

// Home filter wali date ya mahine ke absent students
async function fetchAbsent(isMonth, day, userId) {
    const [year, month] = day.split('-').map(Number);
    const from = isMonth ? `${day.slice(0, 7)}-01` : day;
    const to = isMonth ? fmt(new Date(year, month, 0)) : day; // mahine ka aakhri din

    const records = await fetchAll(() => supabase.from('attendance').select('student_id, date')
        .eq('status', 'absent').gte('date', from).lte('date', to)
        .order('date').order('student_id'));

    const ids = [...new Set(records.map((r) => r.student_id))];
    if (!ids.length) return { students: [], sent: {} };

    const mine = await fetchMyClassIds(userId);
    let studentQuery = supabase.from('students')
        .select('id, name, roll_no, class_id, parent_phone, parent_email, classes(name)')
        .in('id', ids).order('name');
    if (mine) studentQuery = studentQuery.in('class_id', mine);

    const [list, messages] = await Promise.all([
        studentQuery,
        fetchAll(() => supabase.from('absence_messages').select('student_id, date')
            .gte('date', from).lte('date', to)
            .order('date').order('student_id')),
    ]);
    if (list.error) throw list.error;

    const done = new Set(messages.map((m) => `${m.student_id}:${m.date}`));
    const students = list.data.map((s) => {
        const days = records.filter((r) => r.student_id === s.id).map((r) => r.date);
        const contacted = days.filter((d) => done.has(`${s.id}:${d}`)); // jin dates par message gaya
        return { ...s, days, contacted };
    });
    // Contacted tabhi jab har absent din ka message gaya ho
    const sent = Object.fromEntries(students.map((s) => [s.id, s.contacted.length === s.days.length]));
    return { students, sent };
}

const shortDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// solid = bara button, warna sirf gol icon
function Action({ icon, label, solid, onPress }) {
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className={`h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70 ${solid ? 'flex-1 bg-brand' : 'w-12 bg-brand/10'}`}>
            <Ionicons name={icon} size={20} color={solid ? '#fff' : '#0B2E26'} />
            {solid && <Text className="text-sm font-bold text-white">{label}</Text>}
        </Pressable>
    );
}

export default function AbsentStudents() {
    const params = useLocalSearchParams(); // Home se: { mode, date }, class kholne par: { classId, className }
    const pathname = usePathname();
    const classId = params.classId; // khali ho to classes ki list
    const isMonth = params.mode === 'monthly';
    const day = params.date ?? fmt(new Date());
    const isToday = !isMonth && day === fmt(new Date());
    const label = dateLabel(isMonth ? 'monthly' : 'daily', new Date(`${day}T00:00:00`));
    const [picked, setPicked] = useState({}); // { student_id: jis date ka message bhejna hai }
    const [students, setStudents] = useState([]);
    const [sent, setSent] = useState({}); // { student_id: true }
    const [fetching, setFetching] = useState(true);
    const [offline, setOffline] = useState(false); // offline aur cache bhi nahi
    const [editing, setEditing] = useState(null); // jis ka parent number add karna hai
    const [confirmSend, setConfirmSend] = useState(null); // message bhejne ki tasdeeq
    const [phone, setPhone] = useState('');
    const [toast, setToast] = useState(null);
    const [language, setLanguage] = useState('en');
    const [refreshing, setRefreshing] = useState(false);
    const reconnected = useReconnect(); // net aate hi dobara load
    const latest = useRef(0); // purani request ka jawab ignore karne ke liye

    const showError = (message) => setToast({ type: 'error', message });

    // Internet na ho to server ko kuch bheje baghair message dikhayen
    async function online() {
        if (await isOffline()) {
            setEditing(null); // khula modal band ho jaye
            showError('Internet connection required.');
            return false;
        }
        return true;
    }

    async function load() {
        const request = ++latest.current;
        const current = () => request === latest.current;
        let saved = null;
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user.id ?? read('lastUser', '');
            if (session) write('lastUser', userId);
            // v2: purana "poore school" wala cache teacher ko na dikhe
            const key = `students:absent-v2:${userId}:${isMonth ? day.slice(0, 7) : day}`;

            saved = read(key, null);
            if (!current()) return;
            setStudents(saved?.students ?? []);
            setSent(saved?.sent ?? {});
            if (saved) setFetching(false);

            const noNet = await isOffline();
            setOffline(noNet && !saved);
            if (noNet) return;

            const data = await fetchAbsent(isMonth, day, userId);
            write(key, data);
            if (!current()) return;
            setStudents(data.students);
            setSent(data.sent);
        } catch (e) {
            if (!saved && current()) showError(friendlyError(e));
        } finally {
            if (current()) setFetching(false);
        }
    }

    useFocusEffect(
        useCallback(() => {
            load();
            // App background se wapas aaye (ya din badal jaye) to dobara load
            const subscription = AppState.addEventListener('change', (state) => state === 'active' && load());
            return () => subscription.remove();
        }, [isMonth, day, reconnected])
    );

    async function refresh() {
        if (!(await online())) return;
        setRefreshing(true);
        await load(); // errors load() khud handle karta hai
        setRefreshing(false);
    }

    async function markPresent(student) {
        if (!(await online())) return;
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const { error } = await supabase.from('attendance')
                .update({ status: 'present', reason: null, marked_by: session.user.id })
                .eq('student_id', student.id).eq('date', fmt(new Date())).select('student_id').single();
            if (error) throw error;
            await load();
        } catch (e) {
            showError(friendlyError(e));
        }
    }

    // SMS / WhatsApp / Email app khulti hai, Send user khud dabata hai
    async function send(student, via, date) {
        if (!(await online())) return;
        const { subject, text: compose } = LANGUAGES[language];
        const text = encodeURIComponent(compose(student.name, date));
        const url = {
            sms: `sms:${student.parent_phone}${Platform.OS === 'ios' ? '&' : '?'}body=${text}`,
            whatsapp: `https://wa.me/${student.parent_phone?.replace(/\D/g, '')}?text=${text}`,
            email: `mailto:${student.parent_email}?subject=${encodeURIComponent(subject)}&body=${text}`,
        }[via];
        try {
            await Linking.openURL(url);
        } catch {
            return showError('Could not open the app on this phone.');
        }
        // App ko pata nahi chalta ke message gaya ya nahi, is liye poochte hain
        setConfirmSend({ ...student, date });
    }

    async function markContacted() {
        const student = confirmSend;
        setConfirmSend(null);
        if (!(await online())) return;
        const { data: { session } } = await supabase.auth.getSession();
        const { error } = await supabase.from('absence_messages')
            .upsert({ student_id: student.id, date: student.date, sent_by: session.user.id });
        if (error) return showError(friendlyError(error));
        await load();
    }

    async function savePhone() {
        const value = phone.replace(/[\s-]/g, '');
        if (!/^\+[1-9]\d{6,14}$/.test(value)) return showError('Enter the number with country code, like +14155550123');
        if (!(await online())) return;
        const { error } = await supabase.from('students').update({ parent_phone: value }).eq('id', editing.id).select('id').single();
        if (error) return showError(friendlyError(error));
        setEditing(null);
        await load();
    }

    // Class khuli ho to sirf us ke students
    const visible = classId ? students.filter((s) => String(s.class_id) === classId) : students;
    // Har class ka naam, absent aur contacted ki ginti
    const groups = Object.values(students.reduce((all, s) => {
        all[s.class_id] ??= { id: String(s.class_id), name: s.classes?.name ?? 'No class', total: 0, contacted: 0 };
        all[s.class_id].total += 1;
        if (sent[s.id]) all[s.class_id].contacted += 1;
        return all;
    }, {})).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    // Classes ki list wala card
    const renderClass = (item) => (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${item.total} absent`}
            onPress={() => router.push({ pathname, params: { mode: params.mode, date: day, classId: item.id, className: item.name } })}
            className="flex-row items-center gap-3 rounded-[28px] bg-white p-5 active:opacity-70"
        >
            <View className="h-14 min-w-[64px] flex-row items-center justify-center gap-1 rounded-2xl bg-lime/90 px-2">
                <Ionicons name="person-remove" size={18} color="#0B2E26" />
                <Text className="text-xl font-extrabold text-brand">{item.total}</Text>
            </View>
            <View className="flex-1">
                <Text className="text-lg font-bold text-brand">{item.name}</Text>
                <Text className="text-xs text-muted">{item.contacted} of {item.total} contacted</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#0B2E26" />
        </Pressable>
    );

    // Student wala card
    const renderStudent = (item) => {
        // Chuni hui date, warna pehli jis ka message nahi gaya
        const date = picked[item.id] ?? item.days?.find((d) => !item.contacted?.includes(d)) ?? item.days?.[0] ?? day;
        const done = sent[item.id];
        return (
            <View className="gap-4 rounded-[28px] bg-white p-5">
                <View className="flex-row items-center gap-3">
                    <View className="h-14 w-14 items-center justify-center rounded-2xl bg-lime/90">
                        <Text className="text-xl font-extrabold text-brand">{item.name?.trim().charAt(0).toUpperCase() || '?'}</Text>
                    </View>
                    <View className="flex-1">
                        <Text className="text-lg font-bold text-brand">{item.name}</Text>
                        <Text className="text-xs text-muted">{item.classes?.name}, Roll no {item.roll_no ?? '—'}</Text>
                        <View className="mt-1 flex-row items-center gap-1">
                            <Ionicons name={done ? 'checkmark-circle' : 'ellipse'} size={done ? 14 : 8} color={done ? '#15803D' : '#B91C1C'} />
                            <Text className="text-xs font-semibold text-muted">
                                {done ? 'Contacted' : isMonth ? `${item.contacted?.length ?? 0} of ${item.days?.length ?? 0} contacted` : 'Not contacted'}
                            </Text>
                        </View>
                    </View>
                </View>

                {isMonth && (
                    <View className="flex-row flex-wrap gap-2">
                        {(item.days ?? []).map((d) => {
                            const ok = item.contacted?.includes(d);
                            return (
                                <Pressable key={d} accessibilityRole="button" accessibilityLabel={`${shortDate(d)}, ${ok ? 'contacted' : 'not contacted'}`} accessibilityState={{ selected: d === date }} onPress={() => setPicked((p) => ({ ...p, [item.id]: d }))} className={`h-11 flex-row items-center gap-1.5 rounded-full border px-3 ${d === date ? 'border-brand bg-brand/10' : 'border-brand/10'}`}>
                                    <Ionicons name={ok ? 'checkmark' : 'close'} size={14} color={ok ? '#15803D' : '#B91C1C'} />
                                    <Text className="text-sm font-bold text-brand">{shortDate(d)}</Text>
                                </Pressable>
                            );
                        })}
                    </View>
                )}

                <View className="flex-row gap-2">
                    {item.parent_phone ? (
                        <>
                            <Action solid icon="logo-whatsapp" label="WhatsApp" onPress={() => send(item, 'whatsapp', date)} />
                            <Action icon="chatbubble-ellipses" label="SMS" onPress={() => send(item, 'sms', date)} />
                        </>
                    ) : (
                        <Action solid icon="call" label="Add number" onPress={async () => { if (!(await online())) return; setPhone(''); setEditing(item); }} />
                    )}
                    {item.parent_email ? <Action icon="mail" label="Email" onPress={() => send(item, 'email', date)} /> : null}
                </View>

                {isToday && (
                    <Pressable accessibilityRole="button" onPress={() => markPresent(item)} className="min-h-[44px] flex-row items-center justify-center gap-2 border-t border-brand/10 pt-2 active:opacity-60">
                        <Ionicons name="checkmark-circle-outline" size={18} color="#0B2E26" />
                        <Text className="text-sm font-bold text-brand">Mark present</Text>
                    </Pressable>
                )}
            </View>
        );
    };

    // Upar wala summary card, class ke andar zaban bhi
    const renderHeader = () => {
        const total = visible.length;
        const count = visible.filter((x) => sent[x.id]).length;
        return (
            <View className="mb-2 gap-4">
                <View className="rounded-[28px] bg-brand p-6">
                    <Text className="text-sm text-soft">{label}</Text>
                    <View className="mt-2 flex-row items-end gap-2">
                        <Text className="text-5xl font-extrabold text-white">{total}</Text>
                        <Text className="pb-2 text-base text-soft">{total === 1 ? 'student' : 'students'} absent</Text>
                    </View>
                    <View className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                        <View className="h-full rounded-full bg-lime" style={{ width: `${(count / total) * 100}%` }} />
                    </View>
                    <Text className="mt-2 text-xs font-semibold text-lime">{count} of {total} contacted</Text>
                </View>
                {classId && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center gap-2">
                        <Ionicons name="language-outline" size={20} color="#0B2E26" />
                        {Object.entries(LANGUAGES).map(([code, item]) => (
                            <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: language === code }} onPress={() => setLanguage(code)} className={`h-10 justify-center rounded-full px-4 ${language === code ? 'bg-brand' : 'bg-white'}`}>
                                <Text className={`text-sm font-bold ${language === code ? 'text-lime' : 'text-brand'}`}>{item.label}</Text>
                            </Pressable>
                        ))}
                    </ScrollView>
                )}
            </View>
        );
    };

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
            <StatusBar style="light" />
            <ScreenHeader title={classId ? params.className : `Absent: ${label}`} />

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-page">
                <FlatList
                    data={classId ? visible : groups}
                    keyExtractor={(item) => String(item.id)}
                    contentContainerClassName="gap-3 p-5 pb-10"
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#0B2E26']} tintColor="#0B2E26" />
                    }
                    ListHeaderComponent={fetching || !visible.length ? null : renderHeader()}
                    ListEmptyComponent={fetching ? (
                        <Skeleton rows={8} />
                    ) : offline ? <OfflineEmpty /> : (
                        <View className="items-center px-6 py-16">
                            <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/40">
                                <Ionicons name="happy-outline" size={44} color="#0B2E26" />
                            </View>
                            <Text className="mt-5 text-xl font-extrabold text-brand">No absent students</Text>
                            <Text className="mt-2 text-center text-muted">No one has been marked absent for {label}.</Text>
                        </View>
                    )}
                    renderItem={({ item }) => (classId ? renderStudent(item) : renderClass(item))}
                />
            </View>

            <BottomSheet visible={!!editing} onClose={() => setEditing(null)}>
                <Text className="text-xl font-extrabold text-brand">{editing?.name}</Text>
                <Field label="Parent phone (with country code)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
                <Button title="Save number" onPress={savePhone} />
                {editing && <Toast toast={toast} onHide={() => setToast(null)} />}
            </BottomSheet>

            <ConfirmModal
                visible={!!confirmSend}
                title="Did you send the message?"
                message={`Confirm only if the message to ${confirmSend?.name}'s parent was actually sent.`}
                icon="send-outline"
                danger={false}
                confirmLabel="Yes, sent"
                onCancel={() => setConfirmSend(null)}
                onConfirm={markContacted}
            />

            {!editing && <Toast toast={toast} onHide={() => setToast(null)} />}
        </SafeAreaView>
    );
}