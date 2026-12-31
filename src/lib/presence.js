import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { supabase } from './supabase';

let online = new Set(); // online users ki auth ids
const listeners = new Set();
const emit = (next) => { online = next; listeners.forEach((f) => f()); };
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };

// Sirf ek dafa root layout (app/_layout) mein call karein
export function usePresenceTracker() {
    useEffect(() => {
        let channel = null;
        let currentId = null;

        const stop = () => {
            if (channel) supabase.removeChannel(channel);
            channel = null;
            emit(new Set());
        };

        const start = (userId) => {
            if (userId === currentId) return;
            stop();
            currentId = userId;
            if (!userId) return; // logout

            const ch = supabase.channel('online-users', { config: { presence: { key: userId } } });
            channel = ch;
            ch.on('presence', { event: 'sync' }, () => emit(new Set(Object.keys(ch.presenceState()))))
                .subscribe((status) => {
                    if (status === 'SUBSCRIBED' && AppState.currentState === 'active') ch.track({});
                });
        };

        const { data: auth } = supabase.auth.onAuthStateChange((_event, session) => start(session?.user.id ?? null));

        // app background mein jaye to orange, wapas aaye to green
        const app = AppState.addEventListener('change', (state) => {
            if (channel?.state !== 'joined') return;
            if (state === 'active') channel.track({});
            else channel.untrack();
        });

        return () => {
            auth.subscription.unsubscribe();
            app.remove();
            stop();
        };
    }, []);
}

export const useOnline = (userId) => useSyncExternalStore(subscribe, () => online.has(userId));