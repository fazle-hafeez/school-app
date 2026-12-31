import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { friendlyError } from '../lib/errors';
import { isOffline } from '../lib/network';
import { supabase } from '../lib/supabase';
import { Button, Field } from './AuthUI';
import MyPhoto from './MyPhoto';
import Toast from './Toast';

export default function MyDetails() {
    const [user, setUser] = useState(null); // { id, email }
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState('');
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const showError = (message) => setToast({ type: 'error', message });

    useEffect(() => {
        async function load() {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) return;
            const { data, error } = await supabase.from('profiles').select('full_name, phone').eq('id', session.user.id).single();
            if (error) return showError(friendlyError(error));
            setUser(session.user);
            setName(data.full_name ?? '');
            setPhone(data.phone ?? '');
            setEmail(session.user.email ?? '');
        }
        load();
    }, []);

    async function save() {
        const number = phone.replace(/[\s-]/g, '');
        const address = email.trim().toLowerCase();
        if (!name.trim()) return showError('Please enter your name.');
        if (number && !/^\+?\d{7,15}$/.test(number)) return showError('Please enter a valid phone number.');
        if (!/^\S+@\S+\.\S+$/.test(address)) return showError('Please enter a valid email.');
        if (await isOffline()) return showError('Internet connection required.');
        setSaving(true);
        try {
            const { error } = await supabase.from('profiles')
                .update({ full_name: name.trim(), phone: number || null })
                .eq('id', user.id).select('id').single();
            if (error) throw error;

            const emailChanged = address !== user.email?.toLowerCase();
            if (emailChanged) {
                const result = await supabase.auth.updateUser({ email: address });
                if (result.error) throw result.error;
            }
            setToast({ type: 'success', message: emailChanged ? 'Saved. Check your email to confirm the new address.' : 'Your details have been saved.' });
        } catch (e) {
            showError(friendlyError(e));
        } finally {
            setSaving(false);
        }
    }

    return (
        <View className="gap-3">
            <MyPhoto />
            <Field label="Name" value={name} onChangeText={setName} />
            <Field label="Phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
            <Button title="Save changes" loading={saving} onPress={user ? save : () => { }} />
            <Toast toast={toast} onHide={() => setToast(null)} />
        </View>
    );
}