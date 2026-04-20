import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

export default function LoginScreen() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const [authLoading, setAuthLoading] = useState(false);

  // Dedupe guard: a session_id from Emergent auth is one-shot. If two handlers
  // (WebBrowser result + Linking listener) both deliver the same URL, the
  // second call gets a 401 and wipes the first success. Track what we've
  // already exchanged.
  const exchangedRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef<string | null>(null);

  // Redirect to main app if already logged in
  useEffect(() => {
    if (!loading && user) {
      router.replace('/(tabs)');
    }
  }, [user, loading]);

  const exchangeSessionOnce = async (sessionId: string) => {
    if (!sessionId) return;
    if (exchangedRef.current.has(sessionId)) return; // already consumed
    if (inFlightRef.current === sessionId) return;   // in progress
    inFlightRef.current = sessionId;
    try {
      setAuthLoading(true);
      await login(sessionId);
      exchangedRef.current.add(sessionId);
    } catch (error: any) {
      // Only surface the error if we haven't already become logged in from
      // another parallel call. `user` state is checked via the effect below.
      console.error('Login attempt failed for session:', error?.message);
      Alert.alert(
        'Sign-in failed',
        'We could not complete the sign-in. Please tap "Continue with Google" again.',
      );
    } finally {
      inFlightRef.current = null;
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    // Handle deep link / redirect with session_id (Android cold-start + warm)
    const handleUrl = async (url: string | null) => {
      if (!url) return;
      const sessionIdMatch = url.match(/[#?]session_id=([^&]+)/);
      if (sessionIdMatch) {
        await exchangeSessionOnce(sessionIdMatch[1]);
      }
    };

    Linking.getInitialURL().then(handleUrl);
    const subscription = Linking.addEventListener('url', (event) => {
      handleUrl(event.url);
    });

    return () => subscription.remove();
  }, []);

  const handleGoogleLogin = async () => {
    try {
      setAuthLoading(true);

      const redirectUrl = Platform.OS === 'web'
        ? `${window.location.origin}/`
        : Linking.createURL('/');

      const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;

      if (Platform.OS === 'web') {
        window.location.href = authUrl;
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

      if (result.type === 'success' && result.url) {
        const sessionIdMatch = result.url.match(/[#?]session_id=([^&]+)/);
        if (sessionIdMatch) {
          await exchangeSessionOnce(sessionIdMatch[1]);
        }
      }
      // If result.type is 'cancel' or 'dismiss', the deep-link listener above
      // will still catch the session_id if the browser delivered it via the OS.
    } catch (error) {
      console.error('Login error:', error);
    } finally {
      setAuthLoading(false);
    }
  };

  // Web redirect with session_id in hash/query
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const hash = window.location.hash;
      const search = window.location.search;

      let sessionId: string | null = null;
      if (hash.includes('session_id=')) {
        sessionId = hash.split('session_id=')[1]?.split('&')[0];
      } else if (search.includes('session_id=')) {
        sessionId = search.split('session_id=')[1]?.split('&')[0];
      }

      if (sessionId) {
        exchangeSessionOnce(sessionId).finally(() => {
          window.history.replaceState({}, document.title, window.location.pathname);
        });
      }
    }
  }, []);

  if (loading || authLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3b82f6" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  return (
    <LinearGradient
      colors={['#f8fafc', '#e2e8f0', '#f8fafc']}
      style={styles.container}
    >
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Ionicons name="navigate" size={80} color="#3b82f6" />
        </View>

        <Text style={styles.title}>PathPilot</Text>
        <Text style={styles.subtitle}>Route Planner</Text>

        <Text style={styles.description}>
          Plan and optimize your delivery routes with AI-powered intelligence.
          Save time, fuel, and money.
        </Text>

        <View style={styles.features}>
          <View style={styles.featureItem}>
            <Ionicons name="location" size={24} color="#10b981" />
            <Text style={styles.featureText}>Smart Route Planning</Text>
          </View>
          <View style={styles.featureItem}>
            <Ionicons name="time" size={24} color="#f59e0b" />
            <Text style={styles.featureText}>Time Window Support</Text>
          </View>
          <View style={styles.featureItem}>
            <Ionicons name="analytics" size={24} color="#8b5cf6" />
            <Text style={styles.featureText}>AI Optimization</Text>
          </View>
        </View>

        <TouchableOpacity
          data-testid="google-login-button"
          style={styles.loginButton}
          onPress={handleGoogleLogin}
          disabled={authLoading}
        >
          <Ionicons name="logo-google" size={24} color="#fff" />
          <Text style={styles.loginButtonText}>Continue with Google</Text>
        </TouchableOpacity>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  loadingText: {
    color: '#64748b',
    marginTop: 16,
    fontSize: 16,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  iconContainer: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#0f172a',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#3b82f6',
    textAlign: 'center',
    marginBottom: 16,
  },
  description: {
    fontSize: 16,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  features: {
    marginBottom: 40,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  featureText: {
    color: '#1e293b',
    fontSize: 16,
    marginLeft: 12,
  },
  loginButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82f6',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
  },
  loginButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
});
