import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CHUNK = 1800;
/**
 * Keeps the session in the Keychain / Keystore. Values there are limited to about 2 KB, so a
 * session is stored in parts. The part count is written last: an interrupted write reads as signed out.
 */
const secure = {
  async getItem(key: string): Promise<string | null> {
    const count = Number(await SecureStore.getItemAsync(`${key}.count`));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.includes(null) ? null : decodeURIComponent(parts.join(''));
  },
  async setItem(key: string, value: string) {
    // Encoded first, so a character never spans two parts and length equals bytes.
    const text = encodeURIComponent(value);
    const count = Math.ceil(text.length / CHUNK);
    await SecureStore.deleteItemAsync(`${key}.count`);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${key}.${i}`, text.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${key}.count`, String(count));
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.count`));
    await SecureStore.deleteItemAsync(`${key}.count`);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
};
export const sessionStorage = Platform.OS === 'web' ? undefined : secure;
