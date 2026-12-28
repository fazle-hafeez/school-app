import { Redirect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../components/AuthUI';
import SchoolLoader from '../components/SchoolLoader';
import { friendlyError } from '../lib/errors';
import { isOffline } from '../lib/network';
import { getProfile, savedProfile, supabase } from '../lib/supabase';

const MIN_TIME = 2600; // loading screen kam az kam itni der dikhe (ms)

export default function Index() {
  const [href, setHref] = useState(null);
  const [error, setError] = useState('');
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), MIN_TIME);
    return () => clearTimeout(timer);
  }, []);

  const check = useCallback(async () => {
    setError('');
    try {
      const saved = savedProfile();
      if (await isOffline()) {
        if (saved) return setHref(`/${saved.role}`);
        throw new Error('Network request failed');
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return setHref('/login');
      // Pehle se login hai to profile ki API call nahi
      if (saved?.id === session.user.id) return setHref(`/${saved.role}`);

      const profile = await getProfile();
      if (!profile) return setHref('/signup'); // school register nahi hua
      setHref(`/${profile.role}`);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  if (href && waited) return <Redirect href={href} />;

  if (error) {
    return (
      <View className="flex-1 justify-center gap-4 bg-page px-8">
        <Text className="text-center text-xl font-extrabold text-brand">Something went wrong</Text>
        <Text className="text-center text-muted">{error}</Text>
        <Button title="Try again" onPress={check} />
      </View>
    );
  }

  return <SchoolLoader />;
}