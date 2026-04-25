import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

/**
 * Per-driver van bin grid configuration. Drivers pick a shape once
 * (2×3 / 3×3 / 3×4) and we persist it on their account so every
 * subsequent route can render bin labels (A1, B2…) without re-asking.
 *
 * Bin coordinates are spreadsheet-style: row letters A, B, C top→bottom
 * and column digits 1, 2, 3, 4 left→right. So (rows=3, cols=4) gives
 * a 12-bin grid where the bottom-right bin is "C4".
 */
export interface VanLayout {
  rows: number;
  cols: number;
  /** True when the backend returned the default fallback (no saved config yet). */
  is_default: boolean;
}

/** Allowed grid shapes — must match the backend's `ALLOWED_VAN_SHAPES`. */
export const VAN_LAYOUT_OPTIONS: Array<{ rows: number; cols: number; label: string }> = [
  { rows: 2, cols: 3, label: '2×3' },
  { rows: 3, cols: 3, label: '3×3' },
  { rows: 3, cols: 4, label: '3×4' },
];

interface VanLayoutStore {
  layout: VanLayout | null;
  loading: boolean;
  saving: boolean;
  fetchLayout: () => Promise<void>;
  saveLayout: (rows: number, cols: number) => Promise<boolean>;
}

const authFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const token = await AsyncStorage.getItem('session_token');
  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    credentials: 'include',
  });
};

export const useVanLayoutStore = create<VanLayoutStore>((set) => ({
  layout: null,
  loading: false,
  saving: false,

  fetchLayout: async () => {
    set({ loading: true });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/van-layout`);
      if (response.ok) {
        const data: VanLayout = await response.json();
        set({ layout: data });
      }
    } catch (error) {
      console.error('Fetch van layout error:', error);
    } finally {
      set({ loading: false });
    }
  },

  saveLayout: async (rows: number, cols: number) => {
    set({ saving: true });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/van-layout`, {
        method: 'PUT',
        body: JSON.stringify({ rows, cols }),
      });
      if (!response.ok) return false;
      const data: VanLayout = await response.json();
      set({ layout: data });
      return true;
    } catch (error) {
      console.error('Save van layout error:', error);
      return false;
    } finally {
      set({ saving: false });
    }
  },
}));

/** Convert (row index, col index) → spreadsheet bin label, e.g. (0,0) → "A1". */
export const binLabel = (rowIdx: number, colIdx: number): string =>
  `${String.fromCharCode(65 + rowIdx)}${colIdx + 1}`;
