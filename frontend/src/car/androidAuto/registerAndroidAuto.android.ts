import { AppRegistry, Platform } from 'react-native';
import React from 'react';
import Constants from 'expo-constants';
import { AndroidAutoRoot } from './AndroidAutoRoot';

let androidAutoRegistered = false;

export const registerAndroidAuto = async () => {
  if (androidAutoRegistered || Platform.OS !== 'android') {
    return;
  }

  // Safety default: disabled unless explicitly enabled in env.
  // Prevents Expo Go/runtime crashes from old Android Auto reconciler internals.
  const inExpoGo =
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === 'storeClient';
  if (inExpoGo) {
    console.log('[AndroidAuto] Skipped in Expo Go (requires development build).');
    return;
  }

  const runtimeEnabled = process.env.EXPO_PUBLIC_ENABLE_ANDROID_AUTO_RUNTIME === 'true';
  if (!runtimeEnabled) {
    console.log('[AndroidAuto] Runtime disabled (set EXPO_PUBLIC_ENABLE_ANDROID_AUTO_RUNTIME=true to enable in dev build).');
    return;
  }

  try {
    const reconciler = require('react-native-android-auto/src/AndroidAutoReconciler');
    AppRegistry.registerRunnable('androidAuto', () => {
      reconciler.render(React.createElement(AndroidAutoRoot));
    });
    androidAutoRegistered = true;
    console.log('[AndroidAuto] Runnable registered successfully');
  } catch (error) {
    console.warn('[AndroidAuto] Registration skipped:', error);
  }
};
