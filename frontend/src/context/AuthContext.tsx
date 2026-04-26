import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// EXPO_PUBLIC_BACKEND_URL is asserted non-empty in `app/_layout.tsx` at
// module-load time, so a missing value crashes the app cold rather than
// silently issuing relative-URL fetches. The non-null assertion below
// records that invariant for TypeScript.
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL!;

// DEV MODE: Read from env, defaults to false for production builds
const DEV_MODE = (process.env.EXPO_PUBLIC_DEV_MODE || 'false').toLowerCase() === 'true';
const DEV_USER = {
  user_id: 'dev-user-123',
  email: 'dev@example.com',
  name: 'Dev User',
  picture: undefined,
};

interface User {
  user_id: string;
  email: string;
  name: string;
  picture?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (sessionId: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // DEV MODE: Auto-login with dev user
    if (DEV_MODE) {
      setUser(DEV_USER);
      setLoading(false);
      return;
    }
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (token) {
        const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });

        if (response.ok) {
          const userData = await response.json();
          setUser(userData);
        } else {
          await AsyncStorage.removeItem('session_token');
        }
      }
    } catch (error) {
      console.error('Auth check error:', error);
    } finally {
      setLoading(false);
    }
  };

  const login = async (sessionId: string) => {
    try {
      setLoading(true);
      const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-ID': sessionId,
        },
      });

      if (response.ok) {
        const userData = await response.json();
        
        // Use the session_token returned by backend (matches what's stored in DB)
        const sessionToken = userData.session_token || sessionId;
        await AsyncStorage.setItem('session_token', sessionToken);
        setUser(userData);
      } else {
        const errorData = await response.text();
        console.error('Login failed:', errorData);
        throw new Error('Login failed');
      }
    } catch (error) {
      console.error('Login error:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (token) {
        await fetch(`${BACKEND_URL}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      await AsyncStorage.removeItem('session_token');
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
