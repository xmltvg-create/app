import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider } from '../src/context/AuthContext';
import { Platform, StyleSheet } from 'react-native';
import * as Updates from 'expo-updates';
import { ErrorBoundary } from '../src/components/ErrorBoundary';

export default function RootLayout() {
  useEffect(() => {
    const isWebRuntime = typeof document !== 'undefined';
    if (Platform.OS !== 'web' && !isWebRuntime) {
      import('expo-keep-awake')
        .then(({ activateKeepAwakeAsync }) => activateKeepAwakeAsync('planner-global-navigation'))
        .catch((error) => {
          console.warn('[WakeLock] Activation failed:', error);
        });
    }

    // Check for OTA updates on app launch (native builds only).
    // Silent + non-blocking — if the user is offline or an update isn't available,
    // we just continue with the embedded bundle. If one IS available we fetch it
    // and reload the app so the user is on the latest JS next cold start.
    const checkForOtaUpdate = async () => {
      if (Platform.OS === 'web' || __DEV__) return;          // skip in Expo Go / dev
      if (!Updates.isEnabled) return;                         // respect app.json toggle
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (error) {
        console.warn('[OTA] Update check failed (non-fatal):', error);
      }
    };
    checkForOtaUpdate();

    return () => {
      if (Platform.OS !== 'web' && !isWebRuntime) {
        import('expo-keep-awake')
          .then(({ deactivateKeepAwake }) => {
            try {
              deactivateKeepAwake('planner-global-navigation');
            } catch (error) {
              console.warn('[WakeLock] Deactivation failed:', error);
            }
          })
          .catch(() => {
            // No-op
          });
      }
    };

  }, []);

  return (
    <GestureHandlerRootView style={styles.container}>
      <ErrorBoundary>
        <AuthProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: '#0f172a' },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="add-stop" options={{ presentation: 'modal' }} />
            <Stack.Screen name="edit-stop" options={{ presentation: 'modal' }} />
            <Stack.Screen name="import" options={{ presentation: 'modal' }} />
            <Stack.Screen name="stop-detail" options={{ presentation: 'card' }} />
            <Stack.Screen name="android-auto" options={{ presentation: 'card' }} />
          </Stack>
        </AuthProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
