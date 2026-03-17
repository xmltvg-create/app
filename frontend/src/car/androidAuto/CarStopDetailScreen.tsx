import React from 'react';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

type CarAction = 'delivered' | 'skip' | 'failed';

const sendStopAction = async (stopId: string, action: CarAction) => {
  if (!BACKEND_URL) return;
  await fetch(`${BACKEND_URL}/api/car/stop-action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ stop_id: stopId, action }),
  });
};

export const CarStopDetailScreen = (props: any) => {
  const { useCarNavigation } = require('react-native-android-auto/src/AndroidAutoReact');
  const navigation = useCarNavigation();
  const stop = props?.route?.params?.stop;

  if (!stop) {
    return React.createElement(
      'pane-template',
      { title: 'Stop Details', headerAction: 'BACK' },
      React.createElement('row', {
        title: 'No stop data',
        texts: ['Return and pick a stop'],
      })
    );
  }

  return React.createElement(
    'pane-template',
    { title: stop.name || 'Stop Details', headerAction: 'BACK' },
    React.createElement('row', { title: 'Address', texts: [stop.address || 'Unknown'] }),
    React.createElement('row', { title: 'Status', texts: [stop.delivery_status || 'pending'] }),
    React.createElement('row', { title: 'Phone', texts: [stop.mobile_number || 'Not available'] }),
    React.createElement('action', {
      title: 'Mark Delivered',
      onPress: async () => {
        await sendStopAction(stop.id, 'delivered');
        navigation.pop();
      },
    }),
    React.createElement('action', {
      title: 'Skip Stop',
      onPress: async () => {
        await sendStopAction(stop.id, 'skip');
        navigation.pop();
      },
    }),
    React.createElement('action', {
      title: 'Mark Failed',
      onPress: async () => {
        await sendStopAction(stop.id, 'failed');
        navigation.pop();
      },
    }),
    React.createElement('row', {
      title: 'Call Customer',
      texts: [stop.mobile_number ? `Dial: ${stop.mobile_number}` : 'No number available'],
    })
  );
};
