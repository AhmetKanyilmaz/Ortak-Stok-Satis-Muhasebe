import * as SecureStore from 'expo-secure-store';

/**
 * Chunked Expo SecureStore adapter for Supabase auth sessions.
 *
 * Why chunked:
 *  - Android/iOS keystore entries can reject payloads > 2048 bytes, while Supabase JWT
 *    sessions (access_token + refresh_token + user metadata) routinely exceed 2 KB.
 *  - Keys are sanitized to `[A-Za-z0-9._-]` as required by `expo-secure-store`.
 *  - Falls back to an in-memory map only when native SecureStore is unavailable (e.g. Jest/Web).
 */
const CHUNK_SIZE = 1800;

const memoryFallback = new Map<string, string>();

function sanitizeKey(rawKey: string): string {
  return rawKey.replace(/[^A-Za-z0-9._-]/g, '_');
}

function chunkCountKey(baseKey: string): string {
  return `${baseKey}.__chunks`;
}

function chunkItemKey(baseKey: string, index: number): string {
  return `${baseKey}.__chunk_${index}`;
}

async function isSecureStoreAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function clearChunks(baseKey: string): Promise<void> {
  const countRaw = await SecureStore.getItemAsync(chunkCountKey(baseKey));
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;
  if (Number.isInteger(count) && count > 0) {
    for (let i = 0; i < count; i += 1) {
      await SecureStore.deleteItemAsync(chunkItemKey(baseKey, i));
    }
  }
  await SecureStore.deleteItemAsync(chunkCountKey(baseKey));
}

export interface SupabaseAuthStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const secureSessionStorage: SupabaseAuthStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    const safeKey = sanitizeKey(key);
    if (!(await isSecureStoreAvailable())) {
      return memoryFallback.get(safeKey) ?? null;
    }

    const countRaw = await SecureStore.getItemAsync(chunkCountKey(safeKey));
    if (!countRaw) {
      return SecureStore.getItemAsync(safeKey);
    }

    const count = Number.parseInt(countRaw, 10);
    if (!Number.isInteger(count) || count <= 0) {
      return null;
    }

    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const chunk = await SecureStore.getItemAsync(chunkItemKey(safeKey, i));
      if (chunk === null) {
        return null;
      }
      parts.push(chunk);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    const safeKey = sanitizeKey(key);
    if (!(await isSecureStoreAvailable())) {
      memoryFallback.set(safeKey, value);
      return;
    }

    await clearChunks(safeKey);

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(safeKey, value, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
      return;
    }

    await SecureStore.deleteItemAsync(safeKey);
    const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
    for (let i = 0; i < totalChunks; i += 1) {
      const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(chunkItemKey(safeKey, i), slice, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    }
    await SecureStore.setItemAsync(chunkCountKey(safeKey), String(totalChunks), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },

  async removeItem(key: string): Promise<void> {
    const safeKey = sanitizeKey(key);
    if (!(await isSecureStoreAvailable())) {
      memoryFallback.delete(safeKey);
      return;
    }

    await clearChunks(safeKey);
    await SecureStore.deleteItemAsync(safeKey);
  },
};
