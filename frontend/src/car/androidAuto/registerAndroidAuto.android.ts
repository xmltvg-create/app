import { AppRegistry, Platform } from 'react-native';
import React from 'react';
import { AndroidAutoRoot } from './AndroidAutoRoot';

let androidAutoRegistered = false;

export const registerAndroidAuto = async () => {
  if (androidAutoRegistered || Platform.OS !== 'android') {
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
