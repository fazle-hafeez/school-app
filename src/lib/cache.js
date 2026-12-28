import { read, write } from './attendanceStore';
import { isOffline } from './network';

// "attendance:" se shuru, taake attendanceStore ka clearCache() ise bhi saaf kare
const PREFIX = 'attendance:view:';

// Offline: koi fetch nahi, sirf saved data. Online: fetch karo aur save karo.
export async function loadCached(key, fetcher) {
  const saved = read(PREFIX + key, null);
  const useSaved = () => {
    if (saved === null) throw new Error('You are offline. No saved data for this view yet.');
    return { data: saved, offline: true };
  };

  if (await isOffline()) return useSaved();

  try {
    const data = await fetcher();
    write(PREFIX + key, data);
    return { data, offline: false };
  } catch (e) {
    if (saved !== null) return useSaved(); // internet kamzor ho to bhi saved data
    throw e;
  }
}