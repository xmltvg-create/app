export const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
};

export const formatDistance = (meters: number) => {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
};

export const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes} min`;
};

export const getSuburbColor = (suburb: string | null | undefined): string => {
  if (!suburb) return '#6b7280';
  
  const colors = [
    '#e11d48', '#f97316', '#eab308', '#22c55e', '#10b981',
    '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6',
    '#a855f7', '#d946ef', '#ec4899', '#f43f5e', '#fb923c',
    '#4ade80', '#2dd4bf', '#60a5fa', '#c084fc', '#fb7185',
  ];
  
  let hash = 0;
  for (let i = 0; i < suburb.length; i++) {
    hash = suburb.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
};

export const getManeuverIcon = (type: string, modifier: string): string => {
  if (modifier?.includes('left')) return 'arrow-back';
  if (modifier?.includes('right')) return 'arrow-forward';
  if (modifier?.includes('slight left')) return 'arrow-back';
  if (modifier?.includes('slight right')) return 'arrow-forward';
  if (modifier?.includes('sharp left')) return 'return-down-back';
  if (modifier?.includes('sharp right')) return 'return-down-forward';
  if (type === 'arrive') return 'flag';
  if (type === 'depart') return 'navigate';
  if (type === 'roundabout' || type === 'rotary') return 'sync';
  if (type === 'merge') return 'git-merge';
  if (type === 'fork') return 'git-branch';
  return 'arrow-up';
};

export const isPointInPolygon = (point: { lat: number; lng: number }, polygon: { lat: number; lng: number }[]): boolean => {
  if (polygon.length < 3) return false;
  
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng, yi = polygon[i].lat;
    const xj = polygon[j].lng, yj = polygon[j].lat;
    
    if (((yi > point.lat) !== (yj > point.lat)) &&
        (point.lng < (xj - xi) * (point.lat - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
};

export const extractPhoneNumber = (stop: any): string | null => {
  if (!stop) return null;
  
  if (stop.mobile_number) {
    const cleaned = stop.mobile_number.toString().replace(/[-.\s()]/g, '');
    if (cleaned.length >= 8) return cleaned;
  }
  
  const notes = stop.notes || '';
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}/;
  const match = notes.match(phoneRegex);
  if (match) return match[0].replace(/[-.\s()]/g, '');
  
  return null;
};

export const SECTION_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f97316', '#a855f7', '#06b6d4', '#ec4899', '#eab308'];

export const ALERT_TYPES = [
  { type: 'dog', label: 'Aggressive Dog', icon: 'paw' },
  { type: 'gate', label: 'Locked Gate', icon: 'lock-closed' },
  { type: 'road_closure', label: 'Road Closed', icon: 'warning' },
  { type: 'construction', label: 'Construction', icon: 'construct' },
  { type: 'flooding', label: 'Flooding', icon: 'water' },
  { type: 'narrow_road', label: 'Narrow Road', icon: 'resize' },
  { type: 'no_access', label: 'No Vehicle Access', icon: 'car' },
  { type: 'other', label: 'Other Hazard', icon: 'alert-circle' },
];
