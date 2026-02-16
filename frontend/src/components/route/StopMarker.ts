// StopMarker HTML/CSS generation for WebView maps
// Used by both planning and navigation maps

export interface MarkerData {
  id: string;
  lat: number;
  lng: number;
  index: number;
  completed: boolean;
  isCurrent?: boolean;
  name?: string;
  address?: string;
}

export interface HubMarkerData {
  id: string;
  lat: number;
  lng: number;
  order: number;
}

// Planning map marker CSS
export const planningMarkerCSS = `
  .marker {
    width: 30px;
    height: 42px;
    position: relative;
    cursor: pointer;
    filter: drop-shadow(0 3px 4px rgba(0,0,0,0.35));
    transition: opacity 0.3s ease, transform 0.2s ease;
  }
  .marker::before {
    content: '';
    position: absolute;
    top: 0; left: 0;
    width: 30px;
    height: 42px;
    background: #e53e3e;
    border-radius: 50% 50% 50% 50% / 60% 60% 40% 40%;
    clip-path: path('M15,0 C23.28,0 30,6.72 30,15 C30,25.5 15,42 15,42 C15,42 0,25.5 0,15 C0,6.72 6.72,0 15,0 Z');
  }
  .marker .pin-label {
    position: absolute;
    top: 3px; left: 50%;
    transform: translateX(-50%);
    width: 20px; height: 20px;
    background: white;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    color: #e53e3e;
    z-index: 1;
  }
  .marker-completed { opacity: 0.4 !important; }
  .current-loc {
    width: 16px;
    height: 16px;
    background: #3b82f6;
    border: 3px solid white;
    border-radius: 50%;
    box-shadow: 0 0 10px rgba(59,130,246,0.5);
  }
  .hub-marker {
    width: 30px;
    height: 40px;
    position: relative;
    cursor: pointer;
  }
  .hub-marker::before {
    content: '';
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    width: 24px;
    height: 24px;
    background: linear-gradient(135deg, #ef4444, #dc2626);
    border-radius: 50% 50% 50% 0;
    transform: translateX(-50%) rotate(-45deg);
    box-shadow: 0 3px 10px rgba(239,68,68,0.5);
    border: 2px solid white;
  }
  .hub-marker::after {
    content: attr(data-order);
    position: absolute;
    top: 3px;
    left: 50%;
    transform: translateX(-50%);
    color: white;
    font-weight: bold;
    font-size: 11px;
    z-index: 1;
  }
  .hub-marker-shadow {
    position: absolute;
    bottom: -2px;
    left: 50%;
    transform: translateX(-50%);
    width: 20px;
    height: 6px;
    background: radial-gradient(ellipse at center, rgba(0,0,0,0.3) 0%, transparent 70%);
  }
`;

// Navigation map marker CSS
export const navigationMarkerCSS = `
  .stop-marker {
    width: 30px;
    height: 42px;
    position: relative;
    cursor: pointer;
    filter: drop-shadow(0 3px 4px rgba(0,0,0,0.35));
    transition: all 0.3s ease;
  }
  .stop-marker::before {
    content: '';
    position: absolute;
    top: 0; left: 0;
    width: 30px;
    height: 42px;
    background: #e53e3e;
    clip-path: path('M15,0 C23.28,0 30,6.72 30,15 C30,25.5 15,42 15,42 C15,42 0,25.5 0,15 C0,6.72 6.72,0 15,0 Z');
  }
  .stop-marker .pin-label {
    position: absolute;
    top: 3px; left: 50%;
    transform: translateX(-50%);
    width: 20px; height: 20px;
    background: white;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    color: #e53e3e;
    z-index: 1;
  }
  .stop-marker.current {
    width: 36px;
    height: 50px;
    filter: drop-shadow(0 0 8px rgba(229,62,62,0.5)) drop-shadow(0 3px 4px rgba(0,0,0,0.35));
    animation: marker-pulse 1.5s infinite;
  }
  .stop-marker.current::before {
    width: 36px;
    height: 50px;
    clip-path: path('M18,0 C27.94,0 36,8.06 36,18 C36,30.6 18,50 18,50 C18,50 0,30.6 0,18 C0,8.06 8.06,0 18,0 Z');
  }
  .stop-marker.current .pin-label {
    top: 4px;
    width: 24px; height: 24px;
    font-size: 13px;
  }
  .stop-marker.completed { opacity: 0.4 !important; }
  
  @keyframes marker-pulse {
    0%, 100% { box-shadow: 0 0 0 10px rgba(37,99,235,0.3), 0 6px 20px rgba(0,0,0,0.5); }
    50% { box-shadow: 0 0 0 18px rgba(37,99,235,0.15), 0 6px 20px rgba(0,0,0,0.5); }
  }
`;

// Navigation arrow CSS
export const navigationArrowCSS = `
  .nav-arrow {
    width: 0;
    height: 0;
    border-left: 16px solid transparent;
    border-right: 16px solid transparent;
    border-bottom: 36px solid #2563eb;
    filter: drop-shadow(0 4px 8px rgba(0,0,0,0.5));
    position: relative;
    transition: transform 0.3s ease;
  }
  .nav-arrow::before {
    content: '';
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    width: 12px;
    height: 12px;
    background: white;
    border-radius: 50%;
  }
  .nav-arrow::after {
    content: '';
    position: absolute;
    bottom: -36px;
    left: 50%;
    transform: translateX(-50%);
    width: 32px;
    height: 32px;
    background: rgba(37, 99, 235, 0.4);
    border-radius: 50%;
    animation: pulse-ring 1.5s infinite;
  }
  
  @keyframes pulse-ring {
    0% { transform: translateX(-50%) scale(0.8); opacity: 1; }
    100% { transform: translateX(-50%) scale(2.5); opacity: 0; }
  }
  
  .location-dot {
    width: 20px;
    height: 20px;
    background: #3b82f6;
    border: 3px solid white;
    border-radius: 50%;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
  }
`;

// Generate marker creation JavaScript for planning map
export const generatePlanningMarkerJS = (markersJson: string, hubsJson: string) => `
  const markers = ${markersJson};
  const hubMarkers = [];
  const hubs = ${hubsJson};
  
  markers.forEach((m, i) => {
    const el = document.createElement('div');
    el.className = 'marker' + (m.completed ? ' marker-completed' : '');
    const label = document.createElement('div');
    label.className = 'pin-label';
    label.textContent = i + 1;
    el.appendChild(label);
    
    el.onclick = () => {
      window.ReactNativeWebView?.postMessage(JSON.stringify({
        type: 'MARKER_CLICKED',
        stopId: m.id,
        stopIndex: i
      }));
    };
    
    new mapboxgl.Marker(el)
      .setLngLat([m.lng, m.lat])
      .addTo(map);
  });
  
  // Add hub markers
  hubs.forEach((hub) => {
    const el = document.createElement('div');
    el.className = 'hub-marker';
    el.setAttribute('data-order', hub.order);
    const shadow = document.createElement('div');
    shadow.className = 'hub-marker-shadow';
    el.appendChild(shadow);
    const marker = new mapboxgl.Marker(el).setLngLat([hub.lng, hub.lat]).addTo(map);
    hubMarkers.push({ marker, id: hub.id });
  });
`;

// Generate marker creation JavaScript for navigation map
export const generateNavigationMarkerJS = (markersJson: string) => `
  const markers = ${markersJson};
  
  markers.forEach((m) => {
    const el = document.createElement('div');
    el.className = 'stop-marker' + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
    const label = document.createElement('div');
    label.className = 'pin-label';
    label.textContent = m.index;
    el.appendChild(label);
    
    new mapboxgl.Marker(el)
      .setLngLat([m.lng, m.lat])
      .addTo(map);
  });
`;

export default {
  planningMarkerCSS,
  navigationMarkerCSS,
  navigationArrowCSS,
  generatePlanningMarkerJS,
  generateNavigationMarkerJS,
};
