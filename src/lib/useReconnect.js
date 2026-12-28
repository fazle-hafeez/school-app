import * as Network from 'expo-network';
import { useEffect, useState } from 'react';
import { sync } from './attendanceStore';
import { isOffline } from './network';

// Internet wapas aane par number barhta hai, jis se screen dobara fetch karti hai
export function useReconnect() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let wasOffline = false;
    isOffline().then((value) => { wasOffline = value; });

    const subscription = Network.addNetworkStateListener((net) => {
      const offline = net.isConnected === false || net.isInternetReachable === false;
      if (wasOffline && !offline) {
        // Pehle pending attendance bhejo, phir naya data lao
        sync().catch(() => {}).finally(() => setCount((c) => c + 1));
      }
      wasOffline = offline;
    });

    return () => subscription.remove();
  }, []);

  return count;
}