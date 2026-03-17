import React, { useEffect, useState } from 'react';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface CarStop {
  id: string;
  name?: string;
  address: string;
  order: number;
  mobile_number?: string;
  delivery_status?: string;
}

export const CarMainScreen = () => {
  const { useCarNavigation } = require('react-native-android-auto/src/AndroidAutoReact');
  const navigation = useCarNavigation();
  const [loading, setLoading] = useState(true);
  const [stops, setStops] = useState<CarStop[]>([]);

  const loadStops = async () => {
    if (!BACKEND_URL) {
      setStops([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const response = await fetch(`${BACKEND_URL}/api/car/next-stops?limit=20`, {
        credentials: 'include',
      });
      const data = await response.json();
      setStops(Array.isArray(data) ? data : []);
    } catch (error) {
      setStops([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStops();
  }, []);

  const rows = stops.slice(0, 12).map((stop) =>
    React.createElement('row', {
      key: stop.id,
      title: `${stop.order + 1}. ${stop.name || 'Stop'}`,
      texts: [stop.address, `Status: ${stop.delivery_status || 'pending'}`],
      onPress: () => navigation.push('stopDetails', { stop }),
    })
  );

  return React.createElement(
    'list-template',
    { title: 'PathPilot', isLoading: loading },
    React.createElement('item-list', { header: 'Upcoming Stops' }, ...rows)
  );
};
