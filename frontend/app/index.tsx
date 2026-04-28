import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hasConsumedSessionId, markSessionIdConsumed } from '../src/utils/consumedSessionIds';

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

  const exchangeSessionOnce = async (rawSessionId: string) => {
    if (!rawSessionId) return;
    // Normalise so percent-encoded vs decoded variants dedupe against each
    // other — WebBrowser and Linking deliver subtly different URL forms on
    // Android and the raw-string guard slipped through during the
    // 2026-04-23 race (401 immediately followed by 200 in backend logs).
    let sessionId = rawSessionId;
    try { sessionId = decodeURIComponent(rawSessionId); } catch { /* leave as-is */ }

    if (exchangedRef.current.has(sessionId)) return; // already consumed (this JS context)
    if (inFlightRef.current === sessionId) return;   // in progress
    // If another parallel handler already signed us in, bail silently — the
    // second exchange call would hit a demobackend 404 (one-shot session_id)
    // and spuriously surface "Sign-in failed" even though we ARE logged in.
    if (user) { exchangedRef.current.add(sessionId); return; }

    // OTA-reload ghost guard: `Updates.reloadAsync()` after a successful
    // sign-in resets every in-memory ref, and Android may redeliver the
    // same auth redirect URL to the fresh JS context via
    // `Linking.getInitialURL()`. Two layers of persistent defence:
    //   (1) Session token on disk → user is already logged in, bail.
    //   (2) Consumed-session-id list on disk (10-min TTL) → catches the
    //       narrow window between exchange success and AsyncStorage flush.
    // Both match the Emergent Auth playbook rule: skip session_id processing
    // when we already have a session.
    const existingToken = await AsyncStorage.getItem('session_token').catch(() => null);
    if (existingToken) {
      exchangedRef.current.add(sessionId);
      return;
    }
    if (await hasConsumedSessionId(sessionId)) {
      exchangedRef.current.add(sessionId);
      return;
    }

    inFlightRef.current = sessionId;
    try {
      setAuthLoading(true);
      await login(sessionId);
      exchangedRef.current.add(sessionId);
      // Persist the consumed id so a subsequent OTA reload / process kill
      // still sees it as used.
      await markSessionIdConsumed(sessionId);
    } catch (error: any) {
      console.error('Login attempt failed for session:', error?.message);
      // If the parallel call won the race while we were mid-fetch, user is
      // now non-null — don't bother the driver with a failure alert.
      if (user) return;
      // Tiny grace window: setUser() from the sibling call may not have
      // flushed into this closure yet. Re-check AsyncStorage after a tick.
      const token = await AsyncStorage.getItem('session_token').catch(() => null);
      if (token) return;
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

        {/* Hackathon-judge entry — bypasses Google sign-in for the cinematic
            flythrough demo. Public endpoint, no credentials needed. */}
        <TouchableOpacity
          data-testid="watch-demo-button"
          style={styles.demoButton}
          onPress={() => router.push('/demo')}
          disabled={authLoading}
        >
          <Ionicons name="play-circle-outline" size={20} color="#3b82f6" />
          <Text style={styles.demoButtonText}>Watch the 25-second demo</Text>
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
  // Public demo entry — visually subordinate to the primary Google CTA so
  // returning drivers don't accidentally bypass sign-in, but discoverable
  // enough that hackathon judges land on it without help.
  demoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 14,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.35)',
    backgroundColor: 'rgba(59,130,246,0.08)',
  },
  demoButtonText: {
    color: '#3b82f6',
    fontSize: 15,
    fontWeight: '600',
  },
});
