import { mergeProfile, type Profile } from './game/profile';

const KEY = 'meadowjam.profile.v1';

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    return mergeProfile(raw ? JSON.parse(raw) : null);
  } catch {
    return mergeProfile(null);
  }
}

export function saveProfile(p: Profile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: the game still works, it just won't remember */
  }
}

/** Asks the browser not to evict our save under storage pressure. */
export function requestPersistence(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* optional */
  }
}
