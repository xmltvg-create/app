import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

export interface TimeWindow {
  start?: string;
  end?: string;
}

export interface Stop {
  id: string;
  _id?: string;  // MongoDB ID - may be present in some responses
  user_id: string;
  address: string;
  name?: string;
  suburb?: string;
  latitude: number;
  longitude: number;
  priority: string;
  time_window?: TimeWindow;
  notes?: string;
  mobile_number?: string;  // Customer phone number from XLS import
  weight?: number;
  quantity?: number;
  completed?: boolean;
  completed_at?: string;
  order: number;
  created_at: string;
}

export interface StopCreate {
  address: string;
  name?: string;
  suburb?: string;
  latitude: number;
  longitude: number;
  priority?: string;
  time_window?: TimeWindow;
  notes?: string;
  weight?: number;
  quantity?: number;
}

export interface StopUpdate {
  address?: string;
  name?: string;
  suburb?: string;
  latitude?: number;
  longitude?: number;
  priority?: string;
  time_window?: TimeWindow;
  notes?: string;
  weight?: number;
  quantity?: number;
  order?: number;
}

interface OptimizeResult {
  message: string;
  algorithm: string;
  reasoning: string;
  total_distance_km: number;
  stop_count: number;
  started_from_current_location: boolean;
  stops: Stop[];
}

interface OptimizationHub {
  id: string;
  latitude: number;
  longitude: number;
  order: number;
}

interface RefinementSection {
  id: number;
  stop_ids: string[];
}

interface OptimizeOptions {
  algorithm?: 'auto' | 'nearest_neighbor' | 'two_opt' | 'simulated_annealing' | 'genetic' | 'clarke_wright' | 'mapbox' | 'generoute';
  currentLatitude?: number;
  currentLongitude?: number;
  useCurrentLocation?: boolean;
  hubs?: OptimizationHub[];
  sections?: RefinementSection[];  // For route refinement - lasso-drawn sections
}

interface StopsStore {
  stops: Stop[];
  loading: boolean;
  optimizing: boolean;
  fetchStops: () => Promise<void>;
  addStop: (stop: StopCreate) => Promise<Stop>;
  updateStop: (id: string, updates: StopUpdate) => Promise<void>;
  deleteStop: (id: string) => Promise<void>;
  reorderStops: (stopIds: string[]) => Promise<void>;
  optimizeRoute: (options?: OptimizeOptions) => Promise<OptimizeResult | null>;
  completeStop: (id: string) => Promise<void>;
  uncompleteStop: (id: string) => Promise<void>;
  clearStops: () => void;
  deleteAllStops: () => Promise<boolean>;
}

const getAuthHeaders = async (): Promise<HeadersInit> => {
  const token = await AsyncStorage.getItem('session_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
  };
};

const authFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const headers = await getAuthHeaders();
  return fetch(url, {
    ...options,
    headers: { ...headers, ...options.headers },
    credentials: 'include',
  });
};

export const useStopsStore = create<StopsStore>((set, get) => ({
  stops: [],
  loading: false,
  optimizing: false,

  fetchStops: async () => {
    set({ loading: true });
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BACKEND_URL}/api/stops`, { headers });
      if (response.ok) {
        const data = await response.json();
        set({ stops: data });
      }
    } catch (error) {
      console.error('Fetch stops error:', error);
    } finally {
      set({ loading: false });
    }
  },

  addStop: async (stopData: StopCreate) => {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/api/stops`, {
      method: 'POST',
      headers,
      body: JSON.stringify(stopData),
    });

    if (!response.ok) {
      throw new Error('Failed to add stop');
    }

    const newStop = await response.json();
    set((state) => ({ stops: [...state.stops, newStop] }));
    return newStop;
  },

  updateStop: async (id: string, updates: StopUpdate) => {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/api/stops/${id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      throw new Error('Failed to update stop');
    }

    const updatedStop = await response.json();
    set((state) => ({
      stops: state.stops.map((s) => (s.id === id ? updatedStop : s)),
    }));
  },

  deleteStop: async (id: string) => {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/api/stops/${id}`, {
      method: 'DELETE',
      headers,
    });

    if (!response.ok) {
      throw new Error('Failed to delete stop');
    }

    set((state) => ({
      stops: state.stops.filter((s) => s.id !== id),
    }));
  },

  reorderStops: async (stopIds: string[]) => {
    // Optimistically update local state
    const currentStops = get().stops;
    const reorderedStops = stopIds.map((id, index) => {
      const stop = currentStops.find((s) => s.id === id);
      return stop ? { ...stop, order: index } : null;
    }).filter(Boolean) as Stop[];
    
    set({ stops: reorderedStops });

    try {
      const headers = await getAuthHeaders();
      await fetch(`${BACKEND_URL}/api/stops/reorder`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ stop_ids: stopIds }),
      });
    } catch (error) {
      console.error('Reorder error:', error);
      // Revert on error
      set({ stops: currentStops });
    }
  },

  optimizeRoute: async (options?: OptimizeOptions) => {
    set({ optimizing: true });
    try {
      const headers = await getAuthHeaders();
      const body: Record<string, unknown> = {
        algorithm: options?.algorithm || 'auto',
        current_latitude: options?.currentLatitude,
        current_longitude: options?.currentLongitude,
        use_current_location: options?.useCurrentLocation ?? true,
      };
      
      // Add hubs if provided
      if (options?.hubs && options.hubs.length > 0) {
        body.hubs = options.hubs;
      }
      
      // Add sections if provided (route refinement)
      if (options?.sections && options.sections.length > 0) {
        body.sections = options.sections;
      }
      
      const response = await fetch(`${BACKEND_URL}/api/optimize`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error('Optimization failed');
      }

      const result: OptimizeResult = await response.json();
      set({ stops: result.stops });
      return result;
    } catch (error) {
      console.error('Optimize error:', error);
      return null;
    } finally {
      set({ optimizing: false });
    }
  },

  completeStop: async (id: string) => {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/api/stops/${id}/complete`, {
      method: 'POST',
      headers,
    });

    if (response.ok) {
      const updatedStop = await response.json();
      set((state) => ({
        stops: state.stops.map((s) => (s.id === id ? updatedStop : s)),
      }));
    }
  },

  uncompleteStop: async (id: string) => {
    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/api/stops/${id}/uncomplete`, {
      method: 'POST',
      headers,
    });

    if (response.ok) {
      const updatedStop = await response.json();
      set((state) => ({
        stops: state.stops.map((s) => (s.id === id ? updatedStop : s)),
      }));
    }
  },

  clearStops: () => {
    set({ stops: [] });
  },

  deleteAllStops: async () => {
    try {
      const headers = await getAuthHeaders();
      console.log('deleteAllStops - headers:', JSON.stringify(headers));
      console.log('deleteAllStops - BACKEND_URL:', BACKEND_URL);
      
      const response = await fetch(`${BACKEND_URL}/api/stops`, {
        method: 'DELETE',
        headers,
      });

      console.log('deleteAllStops - response status:', response.status);
      
      if (response.ok) {
        set({ stops: [] });
        return true;
      }
      
      const errorText = await response.text();
      console.error('deleteAllStops - error response:', errorText);
      return false;
    } catch (error) {
      console.error('Delete all stops error:', error);
      return false;
    }
  },
}));
