import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stop } from '../../store/stopsStore';
import { ViewMode } from '../../types/route';
import { formatDistance, getManeuverIcon, getGeocodeMetadataEntries } from '../../utils/route';

interface NavigationPanelProps {
  viewMode: ViewMode;
  immersiveMode: boolean;
  setImmersiveMode: (mode: boolean) => void;
  currentStep: any;
  currentLeg: any;
  stops: Stop[];
  currentLegIndex: number;
  showNotesPreview: boolean;
  setShowNotesPreview: (show: boolean) => void;
  isVoiceEnabled: boolean;
  setIsVoiceEnabled: (enabled: boolean) => void;
  currentMapStyle: string;
  cycleMapStyle: () => void;
  speedKmh: number;
  distanceToNextStop: string;
  etaToNextStop: string;
  routeStats: { distance: number; duration: number } | null;
  completedCount: number;
  insets: { top: number; bottom: number };
  isRerouting: boolean;
  canUndo: boolean;
  liveRoute: any;

  onStopNavigation: () => void;
  onMarkDelivered: () => void;
  onMarkFailed: () => void;
  onSkipStop: () => void;
  onUndoStop: () => void;
  onReroute: () => void;
  onShowRouteOverview: () => void;
  onOpenSidebar: () => void;
  onShareETA: () => void;
  onCallCustomer: () => void;
  getSuburbColor: (suburb?: string) => string;
}

export const NavigationPanel: React.FC<NavigationPanelProps> = ({
  immersiveMode,
  setImmersiveMode,
  currentStep,
  currentLeg,
  stops,
  currentLegIndex,
  isVoiceEnabled,
  setIsVoiceEnabled,
  currentMapStyle,
  cycleMapStyle,
  speedKmh,
  etaToNextStop,
  insets,
  isRerouting,
  canUndo,
  liveRoute,

  onStopNavigation,
  onMarkDelivered,
  onMarkFailed,
  onSkipStop,
  onUndoStop,
  onReroute,
  onShowRouteOverview,
  onOpenSidebar,
  onShareETA,
  onCallCustomer,
}) => {
  const realStops = (stops as any[]).filter((s: any) => !s.is_current_location);
  const totalStops = realStops.length || stops.length;
  const currentStopNumber = currentLegIndex + 1;
  const geocodeMetaEntries = useMemo(
    () => getGeocodeMetadataEntries(currentLeg?.to_stop?.geocode_metadata),
    [currentLeg?.to_stop?.geocode_metadata]
  );

  // Count how many stops share the same coordinates as the current stop
  const colocatedCount = useMemo(() => {
    const cur = currentLeg?.to_stop;
    if (!cur) return 1;
    const key = `${Number(cur.latitude).toFixed(5)},${Number(cur.longitude).toFixed(5)}`;
    return realStops.filter((s: any) => {
      return `${Number(s.latitude).toFixed(5)},${Number(s.longitude).toFixed(5)}` === key;
    }).length || 1;
  }, [currentLeg?.to_stop, realStops]);

  return (
    <>
      {/* Minimal Floating Turn Instruction - Tap map to toggle full UI */}
      <TouchableOpacity 
        style={[styles.immersiveTurnBanner, { top: insets.top + 8 }]}
        onPress={() => setImmersiveMode(!immersiveMode)}
        activeOpacity={0.9}
      >
        <View style={styles.immersiveTurnRow}>
          <View style={styles.immersiveTurnIconBox}>
            <Ionicons 
              name={currentStep ? getManeuverIcon(currentStep.type, currentStep.modifier) as any : 'arrow-up'} 
              size={28} 
              color="#fff" 
            />
          </View>
          <View style={styles.immersiveTurnDetails}>
            <Text style={styles.immersiveTurnDist}>
              {currentStep?.distance ? formatDistance(currentStep.distance) : '--'}
            </Text>
            <Text style={styles.immersiveTurnText} numberOfLines={1}>
              {currentStep?.instruction || 'Continue'}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={styles.immersiveExitBtn} onPress={onStopNavigation}>
          <Ionicons name="close" size={22} color="#ef4444" />
        </TouchableOpacity>
      </TouchableOpacity>

      {/* Floating Speed Display - Always visible */}
      <View style={[styles.immersiveSpeedDisplay, { top: insets.top + 80 }]}>
        <Text style={styles.immersiveSpeedValue}>{speedKmh}</Text>
        <Text style={styles.immersiveSpeedUnit}>km/h</Text>
      </View>

      {/* Compact Stats Row - Always visible */}
      <View style={[styles.immersiveStatsRow, { top: insets.top + 80 }]}>
        <View style={styles.immersiveStatChip}>
          <Ionicons name="time-outline" size={14} color="#10b981" />
          <Text style={styles.immersiveStatText}>{etaToNextStop}</Text>
        </View>
        <View style={styles.immersiveStatChip}>
          <Ionicons name="navigate-outline" size={14} color="#3b82f6" />
          <Text style={styles.immersiveStatText}>
            {liveRoute ? formatDistance(liveRoute.distance) : '--'}
          </Text>
        </View>
      </View>

      {/* Expandable Bottom Panel - Tap to expand */}
      {!immersiveMode ? (
        <View style={[styles.immersiveBottomFull, { paddingBottom: insets.bottom + 8 }]}>
          {/* Stop Info */}
          <View style={styles.immersiveStopRow}>
            <View style={styles.immersiveStopBadge}>
              <Text style={styles.immersiveStopNum}>{currentStopNumber}</Text>
              <Text style={styles.immersiveStopOf}>/{totalStops}</Text>
            </View>
            {colocatedCount > 1 && (
              <View style={styles.navMultiplierBadge} data-testid="nav-multiplier-badge">
                <Text style={styles.navMultiplierText}>x{colocatedCount}</Text>
              </View>
            )}
            <View style={styles.immersiveStopInfo}>
              <Text style={styles.immersiveStopName} numberOfLines={1}>
                {currentLeg?.to_stop?.name || currentLeg?.to_stop?.address?.split(',')[0] || 'Next Stop'}
              </Text>
              <Text style={styles.immersiveStopAddress} numberOfLines={1}>
                {currentLeg?.to_stop?.address || ''}
              </Text>
            </View>
            <TouchableOpacity 
              style={styles.immersiveVoiceBtn}
              onPress={cycleMapStyle}
            >
              <Ionicons 
                name={currentMapStyle === 'streets' ? 'map-outline' : currentMapStyle === 'satellite' ? 'earth' : 'globe-outline'} 
                size={20} 
                color={currentMapStyle === 'streets' ? '#64748b' : '#3b82f6'} 
              />
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.immersiveVoiceBtn}
              onPress={() => setIsVoiceEnabled(!isVoiceEnabled)}
            >
              <Ionicons 
                name={isVoiceEnabled ? "volume-high" : "volume-mute"} 
                size={20} 
                color={isVoiceEnabled ? "#3b82f6" : "#64748b"} 
              />
            </TouchableOpacity>
          </View>

          {/* Weight & Quantity Info */}
          <View style={styles.immersiveDetailsRow}>
            {currentLeg?.to_stop?.weight ? (
              <View style={styles.immersiveDetailChip}>
                <Ionicons name="cube-outline" size={14} color="#f59e0b" />
                <Text style={styles.immersiveDetailText}>{currentLeg.to_stop.weight} kg</Text>
              </View>
            ) : null}
            {currentLeg?.to_stop?.quantity ? (
              <View style={styles.immersiveDetailChip}>
                <Ionicons name="layers-outline" size={14} color="#8b5cf6" />
                <Text style={styles.immersiveDetailText}>x{currentLeg.to_stop.quantity}</Text>
              </View>
            ) : null}
          </View>

          {/* Notes - Full width, outside the chips row */}
          {currentLeg?.to_stop?.notes ? (
            <View style={styles.immersiveNotesBox}>
              <Ionicons name="document-text-outline" size={14} color="#94a3b8" style={{ marginTop: 2 }} />
              <Text style={styles.immersiveNotesText}>{currentLeg.to_stop.notes}</Text>
            </View>
          ) : null}

          {/* Quick Actions */}
          <View style={styles.immersiveQuickRow}>
            <TouchableOpacity
              style={styles.immersiveQuickBtn}
              onPress={onShowRouteOverview}
              testID="navigation-overview-button"
            >
              <Ionicons name="scan-outline" size={20} color="#38bdf8" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.immersiveQuickBtn} onPress={onCallCustomer}>
              <Ionicons name="call" size={20} color="#10b981" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.immersiveQuickBtn} onPress={onShareETA}>
              <Ionicons name="share-outline" size={20} color="#3b82f6" />
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.immersiveQuickBtn} 
              onPress={onReroute}
              disabled={isRerouting}
            >
              {isRerouting ? (
                <ActivityIndicator size="small" color="#f59e0b" />
              ) : (
                <Ionicons name="refresh" size={20} color="#f59e0b" />
              )}
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.immersiveQuickBtn, !canUndo && { opacity: 0.4 }]} 
              onPress={onUndoStop}
              disabled={!canUndo}
            >
              <Ionicons name="arrow-undo" size={20} color="#8b5cf6" />
            </TouchableOpacity>
          </View>

          {/* Main Actions - Large buttons */}
          <View style={styles.immersiveMainActions}>
            <TouchableOpacity style={styles.immersiveSkipBtn} onPress={onSkipStop}>
              <Ionicons name="play-skip-forward" size={24} color="#f59e0b" />
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.immersiveDeliveredBtn} onPress={onMarkDelivered}>
              <Ionicons name="checkmark" size={28} color="#fff" />
              <Text style={styles.immersiveDeliveredText}>Delivered</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.immersiveFailedBtn} onPress={onMarkFailed}>
              <Ionicons name="close" size={24} color="#ef4444" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* Persistent Waypoint Overlay - Compact destination info */
        <View style={[styles.immersiveBottomMinimal, { paddingBottom: insets.bottom + 8 }]} testID="immersive-bottom-minimal">
          <TouchableOpacity 
            style={styles.immersiveMinimalInfoExpanded}
            onPress={() => setImmersiveMode(false)}
            activeOpacity={0.8}
            testID="immersive-expand-button"
          >
            <View style={styles.immersiveMinimalBadge}>
              <Text style={styles.immersiveMinimalBadgeText}>{currentStopNumber}</Text>
            </View>
            {colocatedCount > 1 && (
              <View style={styles.navMultiplierBadgeSmall} data-testid="nav-multiplier-badge-minimal">
                <Text style={styles.navMultiplierTextSmall}>x{colocatedCount}</Text>
              </View>
            )}
            <View style={styles.immersiveMinimalDetails}>
              <Text style={styles.immersiveMinimalName} numberOfLines={1} testID="immersive-waypoint-name">
                {currentLeg?.to_stop?.name || currentLeg?.to_stop?.address?.split(',')[0] || 'Next Stop'}
              </Text>
              <Text style={styles.immersiveMinimalAddress} numberOfLines={1} testID="immersive-waypoint-address">
                {currentLeg?.to_stop?.address || `Stop ${currentStopNumber} of ${totalStops}`}
              </Text>
            </View>
            <Ionicons name="chevron-up" size={16} color="#64748b" />
          </TouchableOpacity>

          <View style={styles.immersiveMinimalActions}>
            <TouchableOpacity style={styles.immersiveMinimalDelivered} onPress={onMarkDelivered} testID="immersive-delivered-button">
              <Ionicons name="checkmark" size={26} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </>
  );
};

// Styles are imported from the parent - these are placeholders that reference the same style names
// The actual styles are defined in index.tsx's StyleSheet and passed via the component hierarchy
const styles = StyleSheet.create({
  immersiveTurnBanner: { position: 'absolute', left: 16, right: 16, backgroundColor: '#1e293b', borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 100, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 8 },
  immersiveTurnRow: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  immersiveTurnIconBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  immersiveTurnDetails: { flex: 1 },
  immersiveTurnDist: { fontSize: 18, fontWeight: '700', color: '#fff' },
  immersiveTurnText: { fontSize: 13, color: '#94a3b8', marginTop: 2 },
  immersiveExitBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(239, 68, 68, 0.15)', justifyContent: 'center', alignItems: 'center', marginLeft: 8 },
  immersiveSpeedDisplay: { position: 'absolute', right: 16, backgroundColor: '#1e293b', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center', zIndex: 99, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  immersiveSpeedValue: { fontSize: 22, fontWeight: '800', color: '#fff' },
  immersiveSpeedUnit: { fontSize: 10, color: '#64748b', marginTop: -2 },
  immersiveStatsRow: { position: 'absolute', left: 16, flexDirection: 'row', gap: 8, zIndex: 99 },
  immersiveStatChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(30, 41, 59, 0.9)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  immersiveStatText: { fontSize: 12, color: '#e2e8f0', fontWeight: '600' },
  immersiveBottomFull: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#1e293b', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, zIndex: 100 },
  immersiveStopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  immersiveStopBadge: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  immersiveStopNum: { fontSize: 18, fontWeight: '800', color: '#fff' },
  immersiveStopOf: { fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: -4 },
  immersiveStopInfo: { flex: 1 },
  immersiveStopName: { fontSize: 16, fontWeight: '700', color: '#fff' },
  immersiveStopAddress: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  immersiveVoiceBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center', marginLeft: 6 },
  immersiveDetailsRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  immersiveDetailChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  immersiveDetailText: { fontSize: 12, color: '#cbd5e1' },
  immersiveNotesBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, marginBottom: 12 },
  immersiveNotesText: { fontSize: 13, color: '#e2e8f0', lineHeight: 18, flex: 1 },
  immersiveMetaBox: { backgroundColor: 'rgba(15, 23, 42, 0.45)', borderWidth: 1, borderColor: 'rgba(96, 165, 250, 0.25)', borderRadius: 10, padding: 10, marginBottom: 12 },
  immersiveMetaHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  immersiveMetaTitle: { color: '#bfdbfe', fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  immersiveMetaList: { maxHeight: 120 },
  immersiveMetaRow: { marginBottom: 8 },
  immersiveMetaLabel: { color: '#93c5fd', fontSize: 11, fontWeight: '700' },
  immersiveMetaValue: { color: '#dbeafe', fontSize: 11, marginTop: 2 },
  immersiveQuickRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 12 },
  immersiveQuickBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  immersiveMainActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  immersiveSkipBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(245, 158, 11, 0.15)', justifyContent: 'center', alignItems: 'center' },
  immersiveDeliveredBtn: { flex: 1, height: 48, borderRadius: 24, backgroundColor: '#10b981', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  immersiveDeliveredText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  immersiveFailedBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(239, 68, 68, 0.15)', justifyContent: 'center', alignItems: 'center' },
  immersiveBottomMinimal: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(30, 41, 59, 0.95)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, zIndex: 100, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  immersiveMinimalInfoExpanded: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: 12 },
  immersiveMinimalBadge: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' },
  immersiveMinimalBadgeText: { fontSize: 16, fontWeight: '800', color: '#fff' },
  immersiveMinimalDetails: { flex: 1 },
  immersiveMinimalName: { fontSize: 14, fontWeight: '700', color: '#fff' },
  immersiveMinimalAddress: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  immersiveMinimalActions: { flexDirection: 'row', alignItems: 'center' },
  immersiveMinimalDelivered: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center' },
  navMultiplierBadge: { backgroundColor: '#3b82f6', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, marginRight: 8 },
  navMultiplierText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  navMultiplierBadgeSmall: { backgroundColor: '#3b82f6', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, marginRight: 4 },
  navMultiplierTextSmall: { color: '#fff', fontSize: 10, fontWeight: '800' },
});

export default NavigationPanel;
