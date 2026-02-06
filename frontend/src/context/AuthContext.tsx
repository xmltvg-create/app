import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

// DEV MODE: Skip authentication for development
const DEV_MODE = false;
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
        
        // The session_token from Emergent auth is the same as session_id for auth/me
        // We need to get the session_token that was returned
        // Since the backend stores session_data.session_token, we use that for subsequent requests
        
        // First, try to get session_token from cookie response
        let sessionToken = sessionId; // Default to sessionId as fallback
        
        // For mobile/web, we'll use the sessionId to exchange and the backend
        // will validate subsequent requests with the session_token it stored
        // The backend accepts Authorization: Bearer <session_token>
        
        // Store the session token for future requests
        // The backend stored session_data.session_token, which is what we get from the exchange
        // We need to fetch it - let's make a request to /auth/me to confirm and get user data
        
        // Actually, the Emergent auth returns session_token in the exchange response
        // Let's try to get it from the userData or make a follow-up request
        
        // Try to verify and get the actual session token by checking auth
        const meResponse = await fetch(`${BACKEND_URL}/api/auth/me`, {
          headers: {
            'Authorization': `Bearer ${sessionId}`,
          },
        });
        
        if (meResponse.ok) {
          // sessionId works as the token
          sessionToken = sessionId;
        }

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
