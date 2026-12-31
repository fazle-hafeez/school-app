import { View } from 'react-native';
import { useOnline } from '../lib/presence';

// userId = us bande ki Supabase auth id (student id nahin)
export default function OnlineDot({ userId }) {
    const isOnline = useOnline(userId);
    return (
        <View
            accessibilityLabel={isOnline ? 'Online' : 'Offline'}
            className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white ${isOnline ? 'bg-green-500' : 'bg-orange-500'}`}
        />
    );
}