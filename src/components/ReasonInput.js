import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

export default function ReasonInput({ value, ...props }) {
  const [focused, setFocused] = useState(false);

  return (
    <View className={`mt-2 rounded-xl border px-4 pt-3 pb-2 ${focused ? 'border-blue-500 bg-blue-50' : 'border-brand/10 bg-white'}`}>
      <View className="flex-row justify-between">
        <Text className={`text-xs font-semibold ${focused ? 'text-blue-600' : 'text-muted'}`}>Leave reason · optional</Text>
        <Text className="text-xs text-muted">{value.length}/150</Text>
      </View>
      <TextInput
        value={value}
        placeholder="e.g. Sick, family event"
        placeholderTextColor="#8A9B95"
        selectionColor="#3B82F6"
        underlineColorAndroid="transparent"
        maxLength={150}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="py-2 text-base text-brand"
        {...props}
      />
    </View>
  );
}