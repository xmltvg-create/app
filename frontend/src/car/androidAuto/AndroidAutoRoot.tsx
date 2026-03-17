import React from 'react';
import { CarMainScreen } from './CarMainScreen';
import { CarStopDetailScreen } from './CarStopDetailScreen';

export const AndroidAutoRoot = () => {
  const { Screen, ScreenManager } = require('react-native-android-auto/src/AndroidAutoReact');
  return React.createElement(
    ScreenManager,
    null,
    React.createElement(Screen, { name: 'root', render: CarMainScreen }),
    React.createElement(Screen, { name: 'stopDetails', render: CarStopDetailScreen })
  );
};
