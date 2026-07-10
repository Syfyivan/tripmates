import AsyncStorage from '@react-native-async-storage/async-storage';

// The user's own display nickname, persisted under its own AsyncStorage key
// (mirrors the ai-config persistence pattern) so it never mixes into the city
// state blob. Used as the preferred name when joining a city, recording ledger
// entries, and appending to a city's member roster — falling back to the email
// prefix (the part before '@') when no nickname is set.

const NICKNAME_KEY = 'tripmates:nickname:v1';

export async function loadNickname(): Promise<string> {
  try {
    const stored = await AsyncStorage.getItem(NICKNAME_KEY);
    return typeof stored === 'string' ? stored.trim() : '';
  } catch {
    return '';
  }
}

export async function saveNickname(nickname: string): Promise<void> {
  const trimmed = nickname.trim();

  if (!trimmed) {
    await AsyncStorage.removeItem(NICKNAME_KEY);
    return;
  }

  await AsyncStorage.setItem(NICKNAME_KEY, trimmed);
}
