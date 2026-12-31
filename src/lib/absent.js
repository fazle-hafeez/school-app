import { fmt } from './attendance';
import { supabase } from './supabase';

// Parent ko message is zaban mein jata hai. Nayi zaban yahan add karein.
export const LANGUAGES = {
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

// Chuni hui date ya mahine ke absent students
export async function fetchAbsent(isMonth, day, userId) {
    const [year, month] = day.split('-').map(Number);
    const from = isMonth ? `${day.slice(0, 7)}-01` : day;
    const to = isMonth ? fmt(new Date(year, month, 0)) : day;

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
        const contacted = days.filter((d) => done.has(`${s.id}:${d}`));
        return { ...s, days, contacted };
    });
    const sent = Object.fromEntries(students.map((s) => [s.id, s.contacted.length === s.days.length]));
    return { students, sent };
}