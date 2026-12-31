import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { FlatList, Modal, Pressable, RefreshControl, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import OfflineEmpty from '../../components/OfflineEmpty';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { read, write } from '../../lib/attendanceStore';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

export default function Classes() {
  const { date } = useLocalSearchParams();
  const { height } = useWindowDimensions();
  const [classes, setClasses] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [offline, setOffline] = useState(false); // offline aur cache bhi nahi
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null); // jis class ka naam badal rahe hain
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [toDelete, setToDelete] = useState(null); // { id, name, ...ginti }
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState(null); // jis class ke three dots dabaye
  const reconnected = useReconnect(); // net aate hi dobara load

  const showError = (message) => setToast({ type: 'error', message });
  const hideToast = () => setToast(null);

  async function load() {
    // Internet na ho to session na bhi mile, is liye aakhri user yaad rakhte hain
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user.id ?? read('lastUser', '');
    if (session) write('lastUser', userId);
    const key = `classes:${userId}`;

    // Pehle phone mein saved list dikhayen
    const saved = read(key, null);
    if (saved) {
      setClasses(saved);
      setFetching(false);
    }

    // Offline ho to server ko call hi nahi
    const noNet = await isOffline();
    setOffline(noNet && !saved);
    if (noNet) return setFetching(false);

    const { data, error } = await supabase.from('classes').select('id, name, students(count)').order('name');
    setFetching(false);
    // Saved list dikh rahi ho to error par koi message nahi
    if (error) return saved ? undefined : showError(friendlyError(error));
    setClasses(data);
    write(key, data);
  }

  // Screen par wapas aate hi ya net aate hi dobara load
  useFocusEffect(
    useCallback(() => {
      load().catch((e) => {
        setFetching(false);
        showError(friendlyError(e));
      });
    }, [reconnected])
  );

  async function refresh() {
    if (await isOffline()) return showError('Internet connection required.');
    setRefreshing(true);
    try {
      await load();
    } catch (e) {
      showError(friendlyError(e));
    } finally {
      setRefreshing(false);
    }
  }

  // Internet na ho to server ko kuch bheje baghair message dikhayen
  async function online(action) {
    if (await isOffline()) {
      setEditing(null); // khula modal band ho jaye
      showError(`Internet connection required to ${action} a class.`);
      return false;
    }
    return true;
  }

  async function addClass() {
    const value = name.trim();
    if (!value) return showError('Class name is missing. Please enter a name, e.g. Class 6th (Section A).');
    if (!(await online('add'))) return;
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('school_id')
        .eq('id', session.user.id)
        .single();
      if (profileError) throw profileError;

      const { error } = await supabase.from('classes').insert({ name: value, school_id: profile.school_id });
      if (error) throw error;
      setName('');
      await load();
    } catch (e) {
      showError(e.code === '23505' ? `A class named ${value} already exists.` : friendlyError(e));
    } finally {
      setLoading(false);
    }
  }

  async function openRename(item) {
    if (!(await online('rename'))) return;
    setEditing(item);
    setNewName(item.name);
  }

  async function renameClass() {
    const value = newName.trim();
    if (!value) return showError('Class name cannot be empty.');
    if (!(await online('rename'))) return;
    setSaving(true);
    try {
      // select().single() se pata chalta hai ke row waqai update hui
      const { error } = await supabase.from('classes').update({ name: value }).eq('id', editing.id).select('id').single();
      if (error) throw error;
      setEditing(null);
      await load();
    } catch (e) {
      showError(e.code === '23505' ? `A class named ${value} already exists.` : friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  // Pehle ginti lao, taake principal ko pata ho kya kya khatam hoga
  async function askDelete(item) {
    if (!(await online('delete'))) return;
    const { data, error } = await supabase.rpc('class_delete_info', { p_class: item.id });
    if (error) return showError(friendlyError(error));
    setToDelete({ ...item, ...data });
  }

  // Pehle menu band ho, phir agla modal khule (iPhone par dono saath atak sakte hain)
  function choose(action) {
    const item = menu;
    setMenu(null);
    setTimeout(() => action(item), 350);
  }

  async function removeFiles(bucket, paths) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw error;
    }
  }

  async function deleteClass() {
    // Modal khulne ke baad internet band ho sakta hai
    if (!(await online('delete'))) return setToDelete(null);
    setDeleting(true);
    try {
      // Photos pehle: class delete hone ke baad policy unhein hatane nahi deti
      const { data, error: infoError } = await supabase.rpc('class_delete_info', { p_class: toDelete.id });
      if (infoError) throw infoError;
      await removeFiles('submissions', data.submission_files);
      await removeFiles('homework', data.homework_files);
      const { error } = await supabase.from('classes').delete().eq('id', toDelete.id).select('id').single();
      if (error) throw error;
      await load();
    } catch (e) {
      showError(friendlyError(e));
    } finally {
      setDeleting(false);
      setToDelete(null);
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
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#0B2E26']} tintColor="#0B2E26" />
        }
        ListHeaderComponent={fetching ? null : (
          <View className="gap-3">
            <View className="gap-3 rounded-3xl bg-white p-4">
              <Field label="New class" value={name} onChangeText={setName} placeholder="e.g. 6th (Section A)" />
              <Button title="Add class" loading={loading} onPress={addClass} />
            </View>
            <Text className="mt-3 text-lg font-extrabold text-brand">All classes ({classes.length})</Text>
          </View>
        )}
        ListEmptyComponent={fetching ? (
          <Skeleton rows={8} />
        ) : offline ? <OfflineEmpty /> : (
          <View className="items-center px-6 py-12">
            <View className="h-24 w-24 items-center justify-center rounded-full bg-lime/40">
              <Ionicons name="school" size={40} color="#0B2E26" />
            </View>
            <Text className="mt-5 text-xl font-extrabold text-brand">No classes yet</Text>
            <Text className="mt-2 text-center text-muted">Add your first class using the box above.</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/principal/students',
                params: { id: item.id, title: item.name, ...(date ? { date } : {}) },
              })
            }
            className="flex-row items-center gap-4 rounded-3xl bg-white p-4 active:opacity-70"
          >
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime">
              <Ionicons name="school" size={24} color="#0c071c" />
            </View>
            <View className="flex-1">
              <Text className="text-base font-bold text-brand">{item.name}</Text>
              <Text className="mt-1 text-xs font-semibold text-muted">{item.students?.[0]?.count ?? 0} students · View ›</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Options for ${item.name}`}
              onPress={(e) => setMenu({ ...item, y: e.nativeEvent.pageY })}
              className="h-11 w-11 items-center justify-center active:opacity-60"
            >
              <Ionicons name="ellipsis-vertical" size={20} color="#4F625C" />
            </Pressable>
          </Pressable>
        )}
      />

      {/* Three dots ke paas chhota menu */}
      <Modal visible={!!menu} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setMenu(null)}>
        <Pressable accessibilityLabel="Close menu" onPress={() => setMenu(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.15)' }}>
          <View className="w-44 rounded-2xl bg-white p-2" style={{ position: 'absolute', right: 32, top: Math.min((menu?.y ?? 0) + 8, height - 160), elevation: 8 }}>
            <Pressable accessibilityRole="button" onPress={() => choose(openRename)} className="min-h-[44px] flex-row items-center gap-3 px-3 active:opacity-60">
              <Ionicons name="create-outline" size={18} color="#0B2E26" />
              <Text className="font-semibold text-brand">Rename</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => choose(askDelete)} className="min-h-[44px] flex-row items-center gap-3 px-3 active:opacity-60">
              <Ionicons name="trash-outline" size={18} color="#B91C1C" />
              <Text className="font-semibold text-red-700">Delete</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <BottomSheet visible={!!editing} onClose={() => setEditing(null)}>
        <Text className="text-xl font-extrabold text-brand">Rename class</Text>
        <Field label="Class name" value={newName} onChangeText={setNewName} placeholder="e.g. Class 6-A" />
        <Button title="Save changes" loading={saving} onPress={renameClass} />
        {editing && <Toast toast={toast} onHide={hideToast} />}
      </BottomSheet>

      {!editing && <Toast toast={toast} onHide={hideToast} />}

      <ConfirmModal
        visible={!!toDelete}
        title={`Delete ${toDelete?.name}?`}
        message="All data related to this class (students, attendance, homework and photos) will be permanently deleted."
        confirmLabel="Delete everything"
        loading={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={deleteClass}
      />
    </SafeAreaView>
  );
}