import { loadCached } from './cache';
import { supabase } from './supabase';

// Weekly days off and holidays of the signed-in user's school (cached for offline use)
export async function fetchCalendar() {
    const { data: { session } } = await supabase.auth.getSession();
    const { data } = await loadCached(`calendar:${session.user.id}`, async () => {
        const me = await supabase.from('profiles').select('school_id').eq('id', session.user.id).single();
        if (me.error) throw me.error;
        const [school, holidays] = await Promise.all([
            supabase.from('schools').select('weekly_off').eq('id', me.data.school_id).single(),
            supabase.from('school_holidays').select('date, title').eq('school_id', me.data.school_id).order('date', { ascending: false }),
        ]);
        if (school.error || holidays.error) throw school.error || holidays.error;
        return { weeklyOff: school.data.weekly_off, holidays: holidays.data };
    });
    return data;
}

// Why a 'YYYY-MM-DD' date is off (holiday name or weekly day off); null on a school day
export function offReason(calendar, day) {
    if (!calendar) return null;
    const holiday = calendar.holidays.find((h) => h.date === day);
    if (holiday) return holiday.title;
    return calendar.weeklyOff.includes(new Date(`${day}T00:00:00`).getDay()) ? 'Weekly day off' : null;
}