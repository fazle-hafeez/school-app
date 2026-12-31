import { Text, View } from 'react-native';

// Date tile, title, class aur kitne din baqi
export default function ExamRow({ exam, children }) {
    const date = new Date(`${exam.exam_date}T00:00:00`);
    const days = Math.round((date - new Date().setHours(0, 0, 0, 0)) / 86400000);
    const due = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;

    return (
        <View className="flex-row items-center gap-3">
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF1FF]">
                <Text className="text-lg font-extrabold text-[#0F3D99]">{date.getDate()}</Text>
                <Text className="text-xs font-semibold text-[#0F3D99]">{date.toLocaleDateString('en-GB', { month: 'short' })}</Text>
            </View>
            <View className="flex-1">
                <Text numberOfLines={1} className="text-base font-bold text-[#0A1F4D]">{exam.title}</Text>
                <Text numberOfLines={1} className="text-xs text-slate-500">{exam.classes?.name ?? 'All classes'}</Text>
                <Text className={`text-xs font-bold ${days <= 1 ? 'text-red-600' : 'text-[#0F3D99]'}`}>{due}</Text>
            </View>
            {children}
        </View>
    );
}