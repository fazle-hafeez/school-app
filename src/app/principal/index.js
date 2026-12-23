import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// Sample data. Baad mein Supabase se aayega.
const school = { name: '[GOVT HIGHER SECONDRY SCHOOL KARBOGHA SHARIF]', present: 368, absent: 32 };
const pending = ['Class 4', 'Class 6', 'Class 8'];
const menu = [
  { title: 'Teachers', sub: 'Add aur attendance' },
  { title: 'Students', sub: 'Classes aur list' },
  { title: 'Homework', sub: 'Aaj ka kaam' },
  { title: 'Results', sub: 'Exam aur marks' },
];

export default function Home() {
  const total = school.present + school.absent;
  const percent = total ? Math.round((school.present / total) * 100) : 0;

  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView className="bg-page" contentContainerClassName="pb-6">
        <View className="bg-brand p-6 rounded-b-[36px]">
          <Text className="text-soft text-sm">Assalam-o-Alaikum, Principal Sahib</Text>
          <Text className="text-white text-2xl font-extrabold mt-1">{school.name}</Text>
          <Text className="text-lime text-xs mt-1">✓ Verified school</Text>

          <View className="bg-lime rounded-[28px] p-5 mt-4">
            <Text className="text-brand text-sm font-semibold">Aaj ki student attendance</Text>
            <Text className="text-brand text-6xl font-extrabold">{percent}%</Text>
            <View className="h-2.5 rounded-full bg-brand/20 overflow-hidden">
              {/* width data se aati hai, is liye yahan style zaroori hai */}
              <View className="h-full bg-brand" style={{ width: `${percent}%` }} />
            </View>
            <Text className="text-brand text-sm mt-2.5">{school.present} present, {school.absent} absent</Text>
          </View>
        </View>

        <View className="flex-row flex-wrap justify-between gap-y-3 p-5">
          {menu.map((item) => (
            <Pressable
              key={item.title}
              accessibilityRole="button"
              onPress={() => console.log(item.title)}
              className="w-[48%] min-h-[100px] justify-center bg-white rounded-3xl p-4 active:opacity-70"
            >
              <Text className="text-brand text-base font-bold">{item.title}</Text>
              <Text className="text-muted text-xs mt-1">{item.sub}</Text>
            </Pressable>
          ))}
        </View>

        {pending.length > 0 && (
          <View className="mx-5 p-4 rounded-3xl bg-peach">
            <Text className="text-brand font-bold">{pending.length} classes ki attendance baqi hai</Text>
            <Text className="text-brand mt-1">{pending.join(', ')}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}