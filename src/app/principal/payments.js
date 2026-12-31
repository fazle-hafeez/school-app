import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

const toMonth = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
const studentName = (s) => s?.full_name ?? s?.name ?? 'Student';
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
const money = (n) => `Rs ${Number(n).toLocaleString('en-US')}`;
const statusOf = (r) => (r.amount === 0 ? 'Waived' : r.paid >= r.amount ? 'Paid' : r.paid > 0 ? 'Partial' : 'Unpaid');

const STYLES = {
    Paid: { badge: 'bg-green-100', text: 'text-green-700', bar: '#16A34A', icon: 'checkmark-circle', color: '#15803D' },
    Partial: { badge: 'bg-amber-100', text: 'text-amber-700', bar: '#F59E0B', icon: 'time', color: '#B45309' },
    Unpaid: { badge: 'bg-red-100', text: 'text-red-700', bar: '#EF4444', icon: 'alert-circle', color: '#B91C1C' },
    Waived: { badge: 'bg-purple-100', text: 'text-purple-700', bar: '#7C3AED', icon: 'heart', color: '#6D28D9' },
};
const FILTERS = [['All', 'people'], ...Object.entries(STYLES).map(([name, s]) => [name, s.icon])];

function Ring({ percent }) {
    const length = 2 * Math.PI * 42;
    return (
        <View className="h-28 w-28 items-center justify-center">
            <Svg width={104} height={104} style={{ position: 'absolute' }}>
                <Circle cx={52} cy={52} r={42} stroke="rgba(255,255,255,0.15)" strokeWidth={11} fill="none" />
                {percent > 0 && (
                    <Circle cx={52} cy={52} r={42} stroke="#4CC3FF" strokeWidth={11} fill="none" strokeLinecap="round" strokeDasharray={`${(length * Math.min(percent, 100)) / 100} ${length}`} transform="rotate(-90 52 52)" />
                )}
            </Svg>
            <Text className="text-2xl font-extrabold text-white">{percent}%</Text>
        </View>
    );
}

function Stat({ icon, color, label, value }) {
    return (
        <View className="flex-row items-center gap-2">
            <View className="h-8 w-8 items-center justify-center rounded-xl bg-white/10">
                <Ionicons name={icon} size={17} color={color} />
            </View>
            <View className="flex-1">
                <Text className="text-xs text-white/70">{label}</Text>
                <Text className="text-lg font-extrabold text-white">{value}</Text>
            </View>
        </View>
    );
}

function Action({ icon, label, hint, onPress, disabled, primary }) {
    return (
        <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} className={`flex-1 gap-2 rounded-3xl p-4 active:opacity-70 ${primary ? 'bg-[#0A6CFF]' : 'bg-white'}`}>
            <View className={`h-11 w-11 items-center justify-center rounded-2xl ${primary ? 'bg-white/20' : 'bg-[#E8F1FF]'}`}>
                <Ionicons name={icon} size={22} color={primary ? '#fff' : '#0A6CFF'} />
            </View>
            <View>
                <Text className={`font-extrabold ${primary ? 'text-white' : 'text-[#0A1F4D]'}`}>{label}</Text>
                <Text className={`text-xs ${primary ? 'text-white/80' : 'text-slate-500'}`}>{hint}</Text>
            </View>
        </Pressable>
    );
}

function Button({ icon, title, onPress, loading, light }) {
    const color = light ? '#0A6CFF' : '#fff';
    return (
        <Pressable accessibilityRole="button" disabled={loading} onPress={onPress} className={`min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl active:opacity-70 ${light ? 'bg-[#E8F1FF]' : 'bg-[#0A6CFF]'}`}>
            {loading ? (
                <ActivityIndicator color={color} />
            ) : (
                <>
                    <Ionicons name={icon} size={19} color={color} />
                    <Text className={`font-bold ${light ? 'text-[#0A6CFF]' : 'text-white'}`}>{title}</Text>
                </>
            )}
        </Pressable>
    );
}

export default function Payments() {
    const [date, setDate] = useState(new Date());
    const [classes, setClasses] = useState([]);
    const [classId, setClassId] = useState(null);
    const [records, setRecords] = useState(null); // null = load ho raha hai
    const [filter, setFilter] = useState('All');
    const [search, setSearch] = useState('');
    const [feeOpen, setFeeOpen] = useState(false);
    const [fee, setFee] = useState('');
    const [selected, setSelected] = useState(null);
    const [amount, setAmount] = useState('');
    const [tab, setTab] = useState('Payment');
    const [ownFee, setOwnFee] = useState('');
    const [concessions, setConcessions] = useState({});
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState(null);
    const request = useRef(0); // purana jawab naye par na aaye
    const month = toMonth(date);

    const showError = (message) => setToast({ type: 'error', message });
    const showSuccess = (message) => setToast({ type: 'success', message });
    const hideToast = () => setToast(null);

    const loadClasses = useCallback(async () => {
        const { data, error } = await supabase.from('classes').select('id, name, monthly_fee').order('name');
        if (error) {
            setRecords([]);
            return showError(`Could not load classes: ${error.message}`);
        }
        data.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        setClasses(data);
        setClassId((old) => old ?? data[0]?.id ?? null);
        if (!data.length) setRecords([]);
    }, []);

    const loadRecords = useCallback(async () => {
        if (!classId) return;
        const id = ++request.current;
        const { data, error } = await supabase
            .from('fee_records')
            .select('id, amount, paid, students!inner(*)')
            .eq('month', month)
            .eq('students.class_id', classId);
        const special = await supabase.from('fee_concessions').select('student_id, fee');
        if (id !== request.current) return;
        if (special.error) showError(`Could not load student fees: ${special.error.message}`);
        setConcessions(Object.fromEntries((special.data ?? []).map((x) => [x.student_id, x.fee])));
        if (error) {
            setRecords([]);
            return showError(`Could not load fees: ${error.message}`);
        }
        setRecords(data.sort((a, b) => studentName(a.students).localeCompare(studentName(b.students))));
    }, [classId, month]);

    useEffect(() => { loadClasses(); }, [loadClasses]);
    useEffect(() => {
        setRecords(null);
        loadRecords();
    }, [loadRecords]);

    async function run(action, message) {
        if (await isOffline()) {
            setFeeOpen(false);
            setSelected(null);
            return showError('Internet connection required.');
        }
        setBusy(true);
        try {
            const { error } = await action();
            if (error) throw error;
            await loadClasses();
            await loadRecords();
            setSelected(null);
            setFeeOpen(false);
            showSuccess(message);
        } catch (e) {
            showError(e.message);
        } finally {
            setBusy(false);
        }
    }

    const isNumber = (text) => /^\d+$/.test(text.trim());
    const current = classes.find((c) => c.id === classId);
    const classFee = current?.monthly_fee ?? 0;
    const preview = isNumber(ownFee) ? Number(ownFee) : classFee;

    // Fee badalne se pehle poochein, taake galat raqam na chali jaye
    function confirm(title, message, onYes) {
        Alert.alert(title, message, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Yes, save', onPress: onYes },
        ]);
    }

    const warning = (next, old) => (old > 0 && next >= old * 2 ? '\n\nWarning: this is much higher than before. Check the zeros.' : '');

    function openFee() {
        if (records === null) return;
        if (!current) return showError('Please add a class first.');
        setFee(classFee ? String(classFee) : '');
        setFeeOpen(true);
    }

    function saveFee() {
        if (!isNumber(fee)) return showError('Enter the fee in numbers only.');
        const value = Number(fee);
        const ids = month >= toMonth(new Date())
            ? (records ?? []).filter((r) => concessions[r.students.id] === undefined && r.paid < r.amount && r.paid <= value).map((r) => r.id)
            : [];
        confirm('Save class fee?', `${current.name}: ${money(classFee)} → ${money(value)}${warning(value, classFee)}`, () => run(async () => {
            const saved = await supabase.from('classes').update({ monthly_fee: value }).eq('id', classId).select('id').single();
            if (saved.error || !ids.length) return saved;
            return supabase.from('fee_records').update({ amount: value }).in('id', ids);
        }, 'Class fee saved.'));
    }

    function generate() {
        if (!classes.some((c) => c.monthly_fee > 0)) return showError('Set a class fee first.');
        run(() => supabase.rpc('generate_fees', { p_month: month }), 'Fees are up to date.');
    }

    function savePaid(value) {
        if (!isNumber(value) || Number(value) > selected.amount) {
            return showError(`Enter an amount from 0 to ${selected.amount}.`);
        }
        const paid = Number(value);
        run(
            () => supabase.from('fee_records')
                .update({ paid, paid_at: paid ? new Date().toISOString() : null })
                .eq('id', selected.id).select('id').single(),
            'Payment saved.'
        );
    }

    // value null = is bache par dobara class fee
    function saveOwnFee(value) {
        if (value !== null && !isNumber(value)) return showError('Enter the fee in numbers only.');
        const now = toMonth(new Date());
        const next = value === null ? classFee : Number(value);
        confirm('Change student fee?', `${studentName(selected.students)}: ${money(selected.amount)} → ${money(next)}${warning(next, selected.amount)}`, () => run(
            () => supabase.rpc('set_student_fee', {
                p_student: selected.students.id,
                p_fee: value === null ? null : next,
                p_month: month > now ? month : now,
            }),
            'Student fee saved.'
        ));
    }

    function openStudent(r) {
        setSelected(r);
        setTab('Payment');
        setOwnFee(String(concessions[r.students.id] ?? ''));
        setAmount(r.paid ? String(r.paid) : '');
    }

    const changeMonth = (step) => setDate((d) => new Date(d.getFullYear(), d.getMonth() + step, 1));

    const list = records ?? [];
    const collected = list.reduce((t, r) => t + r.paid, 0);
    const due = list.reduce((t, r) => t + r.amount, 0);
    const percent = due ? Math.floor((collected / due) * 100) : 0;
    const count = (name) => (name === 'All' ? list.length : list.filter((r) => statusOf(r) === name).length);
    const shown = list.filter(
        (r) => (filter === 'All' || statusOf(r) === filter) && studentName(r.students).toLowerCase().includes(search.trim().toLowerCase())
    );

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <ScreenHeader title="Payments" />

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-[#F3F6FC]">
                <ScrollView contentContainerClassName="gap-4 p-5 pb-10" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    <View className="overflow-hidden rounded-[32px] bg-[#0F3D99] p-5">
                        <View className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/5" />
                        <View className="flex-row items-center justify-between">
                            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => changeMonth(-1)} className="h-11 w-11 items-center justify-center rounded-full bg-white/10 active:opacity-60">
                                <Ionicons name="chevron-back" size={20} color="#fff" />
                            </Pressable>
                            <View className="flex-row items-center gap-2">
                                <Ionicons name="calendar" size={16} color="#4CC3FF" />
                                <Text className="font-bold text-white">{date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
                            </View>
                            <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => changeMonth(1)} className="h-11 w-11 items-center justify-center rounded-full bg-white/10 active:opacity-60">
                                <Ionicons name="chevron-forward" size={20} color="#fff" />
                            </Pressable>
                        </View>

                        <View className="mt-4 flex-row items-center gap-4">
                            <Ring percent={percent} />
                            <View className="flex-1 gap-3">
                                <Stat icon="checkmark-circle" color="#4ADE80" label="Received" value={records ? money(collected) : '—'} />
                                <Stat icon="hourglass" color="#FBBF24" label="Remaining" value={records ? money(due - collected) : '—'} />
                            </View>
                        </View>
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
                        {classes.map((c) => (
                            <Pressable key={c.id} accessibilityRole="button" onPress={() => setClassId(c.id)} className={`h-11 flex-row items-center gap-2 rounded-full px-5 ${classId === c.id ? 'bg-[#0A6CFF]' : 'bg-white'}`}>
                                <Ionicons name="school" size={16} color={classId === c.id ? '#fff' : '#0A6CFF'} />
                                <Text className={`font-bold ${classId === c.id ? 'text-white' : 'text-[#0A1F4D]'}`}>{c.name}</Text>
                            </Pressable>
                        ))}
                    </ScrollView>

                    <View className="flex-row gap-3">
                        <Action icon="pricetag" label={classFee ? money(classFee) : 'Set fee'} hint="Class fee" onPress={openFee} disabled={busy} />
                        <Action primary icon="flash" label="Generate" hint="Monthly fees" onPress={generate} disabled={busy} />
                    </View>

                    {list.length > 0 && (
                        <>
                            <View className="min-h-[52px] flex-row items-center gap-2 rounded-2xl bg-white px-4">
                                <Ionicons name="search" size={18} color="#94A3B8" />
                                <TextInput accessibilityLabel="Search student" value={search} onChangeText={setSearch} placeholder="Search student" placeholderTextColor="#94A3B8" className="flex-1 text-[#0A1F4D]" />
                            </View>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
                                {FILTERS.map(([name, icon]) => (
                                    <Pressable key={name} accessibilityRole="button" onPress={() => setFilter(name)} className={`h-11 flex-row items-center gap-1.5 rounded-2xl px-4 ${filter === name ? 'bg-[#0A1F4D]' : 'bg-white'}`}>
                                        <Ionicons name={icon} size={15} color={filter === name ? '#fff' : STYLES[name]?.color ?? '#0A6CFF'} />
                                        <Text className={`text-xs font-bold ${filter === name ? 'text-white' : 'text-slate-600'}`}>{name} {count(name)}</Text>
                                    </Pressable>
                                ))}
                            </ScrollView>
                        </>
                    )}

                    {records === null ? (
                        <Skeleton rows={5} />
                    ) : shown.length === 0 ? (
                        <View className="items-center px-6 py-10">
                            <View className="h-20 w-20 items-center justify-center rounded-full bg-[#E8F1FF]">
                                <Ionicons name="wallet" size={34} color="#0A6CFF" />
                            </View>
                            <Text className="mt-4 text-lg font-extrabold text-[#0A1F4D]">{list.length ? 'No student found' : 'No fees yet'}</Text>
                            <Text className="mt-1 text-center text-slate-500">
                                {list.length ? 'Try another name or filter.' : 'Set the class fee, then tap Generate.'}
                            </Text>
                        </View>
                    ) : (
                        shown.map((r) => {
                            const status = statusOf(r);
                            const s = STYLES[status];
                            const name = studentName(r.students);
                            return (
                                <Pressable key={r.id} accessibilityRole="button" onPress={() => openStudent(r)} className="rounded-3xl bg-white p-4 active:opacity-70">
                                    <View className="flex-row items-center gap-3">
                                        <View className="h-12 w-12 items-center justify-center rounded-full border-2 bg-[#E8F1FF]" style={{ borderColor: s.bar }}>
                                            <Text className="font-extrabold text-[#0A1F4D]">{initials(name)}</Text>
                                        </View>
                                        <View className="flex-1">
                                            <Text numberOfLines={1} className="text-base font-bold text-[#0A1F4D]">{name}</Text>
                                            <Text className="text-xs text-slate-500">
                                                {money(r.paid)} of {money(r.amount)}
                                            </Text>
                                            {concessions[r.students.id] !== undefined && classFee > r.amount && (
                                                <Text className="text-xs font-semibold text-purple-700">
                                                    Actual {money(classFee)} · Discount {money(classFee - r.amount)}
                                                </Text>
                                            )}
                                        </View>
                                        <View className={`flex-row items-center gap-1 rounded-full px-3 py-1.5 ${s.badge}`}>
                                            <Ionicons name={s.icon} size={14} color={s.color} />
                                            <Text className={`text-xs font-bold ${s.text}`}>{status}</Text>
                                        </View>
                                    </View>
                                    <View className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                                        <View className="h-full rounded-full" style={{ width: `${r.amount ? (r.paid / r.amount) * 100 : 100}%`, backgroundColor: s.bar }} />
                                    </View>
                                </Pressable>
                            );
                        })
                    )}
                </ScrollView>
            </View>

            <BottomSheet visible={feeOpen} onClose={() => setFeeOpen(false)}>
                <Text className="text-xl font-extrabold text-[#0A1F4D]">Monthly fee · {current?.name}</Text>
                <Field label="Amount (Rs)" value={fee} onChangeText={setFee} placeholder="e.g. 2500" keyboardType="number-pad" />
                <Text className="text-xs text-slate-500">Unpaid fees of this month will change too. Paid and past months stay the same.</Text>
                <Button icon="save" title="Save fee" loading={busy} onPress={saveFee} />
                {feeOpen && <Toast toast={toast} onHide={hideToast} />}
            </BottomSheet>

            <BottomSheet visible={!!selected} onClose={() => setSelected(null)}>
                <Text className="text-xl font-extrabold text-[#0A1F4D]">{studentName(selected?.students)}</Text>
                <Text className="text-slate-500">Total fee {money(selected?.amount ?? 0)}</Text>
                <View className="flex-row rounded-2xl bg-[#F3F6FC] p-1">
                    {['Payment', 'Student fee'].map((name) => (
                        <Pressable key={name} accessibilityRole="button" onPress={() => setTab(name)} className={`h-11 flex-1 items-center justify-center rounded-xl ${tab === name ? 'bg-[#0A6CFF]' : ''}`}>
                            <Text className={`font-bold ${tab === name ? 'text-white' : 'text-slate-500'}`}>{name}</Text>
                        </Pressable>
                    ))}
                </View>
                {tab === 'Payment' ? (
                    <>
                        <Field label="Total amount paid" value={amount} onChangeText={setAmount} placeholder="0" keyboardType="number-pad" />
                        <Button icon="save" title="Save amount" loading={busy} onPress={() => savePaid(amount)} />
                        <Button light icon="checkmark-done" title="Mark fully paid" loading={busy} onPress={() => savePaid(String(selected.amount))} />
                    </>
                ) : (
                    <>
                        <View className="rounded-3xl bg-[#0F3D99] p-5">
                            <Text className="text-xs text-white/70">New monthly fee</Text>
                            <Text className="text-4xl font-extrabold text-white">{money(preview)}</Text>
                            {preview < classFee && (
                                <Text className="mt-1 font-bold text-[#4CC3FF]">You save {money(classFee - preview)}</Text>
                            )}
                        </View>
                        {classFee > 0 && (
                            <View className="flex-row gap-2">
                                {[10, 25, 50, 100].map((p) => {
                                    const value = String(Math.round(classFee * (1 - p / 100)));
                                    return (
                                        <Pressable key={p} accessibilityRole="button" onPress={() => setOwnFee(value)} className={`h-11 flex-1 items-center justify-center rounded-2xl ${ownFee === value ? 'bg-[#0A6CFF]' : 'bg-[#E8F1FF]'}`}>
                                            <Text className={`text-xs font-bold ${ownFee === value ? 'text-white' : 'text-[#0A6CFF]'}`}>{p === 100 ? 'Free' : `${p}% off`}</Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        )}
                        <Field label="Or type the final fee" value={ownFee} onChangeText={setOwnFee} placeholder="e.g. 1000" keyboardType="number-pad" />
                        <Button icon="save" title="Save student fee" loading={busy} onPress={() => saveOwnFee(ownFee)} />
                        <Button light icon="refresh" title="Use class fee again" loading={busy} onPress={() => saveOwnFee(null)} />
                    </>
                )}
                {selected && <Toast toast={toast} onHide={hideToast} />}
            </BottomSheet>

            {!selected && !feeOpen && <Toast toast={toast} onHide={hideToast} />}
        </SafeAreaView>
    );
}