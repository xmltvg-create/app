import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationLeg, LiveRoute } from '../../src/types/route';
import { formatDistance } from '../../src/utils/route';

interface NavigationPanelProps {
  insets: { top: number; bottom: number };
  currentStep: any;
  nextStep: any;
  currentSpeed: number;
  immersiveMode: boolean;
  currentStopNumber: number;
  totalStops: number;
  currentLeg: NavigationLeg | null;
  voiceEnabled: boolean;
  mapStyle: 'streets' | 'satellite' | 'hybrid';
  liveRoute: LiveRoute | null;
  isRerouting: boolean;
  undoHistory: any[];
  getETA: () => string;
  getManeuverIcon: (type?: string, modifier?: string) => string;
  setImmersiveMode: (v: boolean) => void;
  stopNavigation: () => void;
  handleCallCustomer: () => void;
  handleShareETA: () => void;
  handleReroute: () => void;
  handleUndo: () => void;
  handleSkipStop: () => void;
  handleMarkDelivered: () => void;
  handleMarkFailed: () => void;
  setVoiceEnabled: (v: boolean) => void;
  setMapStyle: (s: 'streets' | 'satellite' | 'hybrid') => void;
}

export const NavigationPanel = ({
  insets, currentStep, currentSpeed, immersiveMode,
  currentStopNumber, totalStops, currentLeg, voiceEnabled, mapStyle,
  liveRoute, isRerouting, undoHistory, getETA, getManeuverIcon,
  setImmersiveMode, stopNavigation, handleCallCustomer, handleShareETA,
  handleReroute, handleUndo, handleSkipStop, handleMarkDelivered,
  handleMarkFailed, setVoiceEnabled, setMapStyle,
}: NavigationPanelProps) => {
  return (
    <>
      {/* Turn Instruction Banner */}
      <TouchableOpacity 
        style={[s.immersiveTurnBanner, { top: insets.top + 8 }]}
        onPress={() => setImmersiveMode(!immersiveMode)}
        activeOpacity={0.9}
        data-testid="nav-turn-banner"
      >
        <View style={s.immersiveManeuver}>
          <Ionicons 
            name={currentStep ? getManeuverIcon(currentStep.type, currentStep.modifier) as any : 'arrow-up'} 
            size={32} color="#1d4ed8" 
          />
        </View>
        <View style={s.immersiveTurnInfo}>
          <Text style={s.immersiveTurnDistance}>
            {currentStep?.distance ? formatDistance(currentStep.distance) : '--'}
          </Text>
          <Text style={s.immersiveTurnText} numberOfLines={1}>
            {currentStep?.instruction || 'Continue'}
          </Text>
        </View>
        <TouchableOpacity style={s.immersiveExitBtn} onPress={stopNavigation}>
          <Ionicons name="close" size={22} color="#ef4444" />
        </TouchableOpacity>
      </TouchableOpacity>

      {/* Speed Display */}
      <View style={[s.immersiveSpeedDisplay, { top: insets.top + 80 }]}>
        <Text style={s.immersiveSpeedValue}>{currentSpeed}</Text>
        <Text style={s.immersiveSpeedUnit}>km/h</Text>
      </View>

      {/* Stats Row */}
      {!immersiveMode && (
        <View style={[s.immersiveStatsRow, { top: insets.top + 80 }]}>
          <View style={s.immersiveStatChip}>
            <Ionicons name="time-outline" size={14} color="#10b981" />
            <Text style={s.immersiveStatText}>{getETA()}</Text>
          </View>
          <View style={s.immersiveStatChip}>
            <Ionicons name="navigate-outline" size={14} color="#3b82f6" />
            <Text style={s.immersiveStatText}>
              {liveRoute ? formatDistance(liveRoute.distance) : '--'}
            </Text>
          </View>
        </View>
      )}

      {/* Bottom Panel */}
      {!immersiveMode ? (
        <View style={[s.immersiveBottomFull, { paddingBottom: insets.bottom + 8 }]}>
          <View style={s.immersiveStopRow}>
            <View style={s.immersiveStopBadge}>
              <Text style={s.immersiveStopNum}>{currentStopNumber}</Text>
              <Text style={s.immersiveStopOf}>/{totalStops}</Text>
            </View>
            <View style={s.immersiveStopInfo}>
              <Text style={s.immersiveStopName} numberOfLines={1}>
                {currentLeg?.to_stop?.name || currentLeg?.to_stop?.address?.split(',')[0] || 'Next Stop'}
              </Text>
              <Text style={s.immersiveStopAddress} numberOfLines={1}>
                {currentLeg?.to_stop?.address || ''}
              </Text>
            </View>
            <TouchableOpacity 
              style={s.immersiveVoiceBtn}
              onPress={() => {
                const styles: ('streets' | 'satellite' | 'hybrid')[] = ['streets', 'satellite', 'hybrid'];
                const ci = styles.indexOf(mapStyle);
                setMapStyle(styles[(ci + 1) % styles.length]);
              }}
            >
              <Ionicons 
                name={mapStyle === 'streets' ? 'map-outline' : mapStyle === 'satellite' ? 'earth' : 'globe-outline'} 
                size={20} color={mapStyle === 'streets' ? '#64748b' : '#3b82f6'} 
              />
            </TouchableOpacity>
            <TouchableOpacity style={s.immersiveVoiceBtn} onPress={() => setVoiceEnabled(!voiceEnabled)}>
              <Ionicons 
                name={voiceEnabled ? "volume-high" : "volume-mute"} 
                size={20} color={voiceEnabled ? "#3b82f6" : "#64748b"} 
              />
            </TouchableOpacity>
          </View>

          {/* Details Row */}
          <View style={s.immersiveDetailsRow}>
            {currentLeg?.to_stop?.weight ? (
              <View style={s.immersiveDetailChip}>
                <Ionicons name="cube-outline" size={14} color="#f59e0b" />
                <Text style={s.immersiveDetailText}>{currentLeg.to_stop.weight} kg</Text>
              </View>
            ) : null}
            {currentLeg?.to_stop?.quantity ? (
              <View style={s.immersiveDetailChip}>
                <Ionicons name="layers-outline" size={14} color="#8b5cf6" />
                <Text style={s.immersiveDetailText}>x{currentLeg.to_stop.quantity}</Text>
              </View>
            ) : null}
            {currentLeg?.to_stop?.notes ? (
              <View style={[s.immersiveDetailChip, { flex: 1 }]}>
                <Ionicons name="document-text-outline" size={14} color="#64748b" />
                <Text style={s.immersiveDetailText} numberOfLines={1}>{currentLeg.to_stop.notes}</Text>
              </View>
            ) : null}
          </View>

          {/* Quick Actions */}
          <View style={s.immersiveQuickRow}>
            <TouchableOpacity style={s.immersiveQuickBtn} onPress={handleCallCustomer} data-testid="nav-call-btn">
              <Ionicons name="call" size={20} color="#10b981" />
            </TouchableOpacity>
            <TouchableOpacity style={s.immersiveQuickBtn} onPress={handleShareETA} data-testid="nav-share-btn">
              <Ionicons name="share-outline" size={20} color="#3b82f6" />
            </TouchableOpacity>
            <TouchableOpacity style={s.immersiveQuickBtn} onPress={handleReroute} disabled={isRerouting} data-testid="nav-reroute-btn">
              {isRerouting ? <ActivityIndicator size="small" color="#f59e0b" /> : <Ionicons name="refresh" size={20} color="#f59e0b" />}
            </TouchableOpacity>
            <TouchableOpacity 
              style={[s.immersiveQuickBtn, undoHistory.length === 0 && { opacity: 0.4 }]} 
              onPress={handleUndo} disabled={undoHistory.length === 0} data-testid="nav-undo-btn"
            >
              <Ionicons name="arrow-undo" size={20} color="#8b5cf6" />
            </TouchableOpacity>
          </View>

          {/* Main Actions */}
          <View style={s.immersiveMainActions}>
            <TouchableOpacity style={s.immersiveSkipBtn} onPress={handleSkipStop} data-testid="nav-skip-btn">
              <Ionicons name="play-skip-forward" size={24} color="#f59e0b" />
            </TouchableOpacity>
            <TouchableOpacity style={s.immersiveDeliveredBtn} onPress={handleMarkDelivered} data-testid="nav-delivered-btn">
              <Ionicons name="checkmark" size={28} color="#fff" />
              <Text style={s.immersiveDeliveredText}>Delivered</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.immersiveFailedBtn} onPress={handleMarkFailed} data-testid="nav-failed-btn">
              <Ionicons name="close" size={24} color="#ef4444" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={[s.immersiveBottomMinimal, { paddingBottom: insets.bottom + 8 }]}>
          <TouchableOpacity style={s.immersiveMinimalInfo} onPress={() => setImmersiveMode(false)}>
            <Text style={s.immersiveMinimalStop}>Stop {currentStopNumber}/{totalStops}</Text>
            <Ionicons name="chevron-up" size={18} color="#64748b" />
          </TouchableOpacity>
          <TouchableOpacity style={s.immersiveMinimalDelivered} onPress={handleMarkDelivered} data-testid="nav-minimal-delivered-btn">
            <Ionicons name="checkmark" size={26} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </>
  );
};

const s = StyleSheet.create({
  immersiveTurnBanner: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.97)', borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 8 },
  immersiveManeuver: { width: 48, height: 48, borderRadius: 12, backgroundColor: 'rgba(59,130,246,0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  immersiveTurnInfo: { flex: 1 },
  immersiveTurnDistance: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  immersiveTurnText: { fontSize: 14, color: '#475569', marginTop: 2 },
  immersiveExitBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(239,68,68,0.1)', justifyContent: 'center', alignItems: 'center' },
  immersiveSpeedDisplay: { position: 'absolute', right: 12, backgroundColor: 'rgba(15,23,42,0.85)', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, alignItems: 'center', minWidth: 52 },
  immersiveSpeedValue: { fontSize: 20, fontWeight: '700', color: '#fff' },
  immersiveSpeedUnit: { fontSize: 10, color: '#94a3b8', marginTop: -2 },
  immersiveStatsRow: { position: 'absolute', left: 12, flexDirection: 'row', gap: 8 },
  immersiveStatChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 8, paddingVertical: 4, paddingHorizontal: 8 },
  immersiveStatText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  immersiveBottomFull: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(255,255,255,0.98)', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 14, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 12 },
  immersiveStopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  immersiveStopBadge: { flexDirection: 'row', alignItems: 'baseline', backgroundColor: '#0f172a', borderRadius: 10, paddingVertical: 4, paddingHorizontal: 8, marginRight: 10 },
  immersiveStopNum: { fontSize: 16, fontWeight: '700', color: '#fff' },
  immersiveStopOf: { fontSize: 11, color: '#64748b' },
  immersiveStopInfo: { flex: 1, marginRight: 8 },
  immersiveStopName: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  immersiveStopAddress: { fontSize: 12, color: '#64748b', marginTop: 1 },
  immersiveVoiceBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center', marginLeft: 4 },
  immersiveDetailsRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  immersiveDetailChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#f8fafc', borderRadius: 6, paddingVertical: 3, paddingHorizontal: 6 },
  immersiveDetailText: { fontSize: 12, color: '#475569' },
  immersiveQuickRow: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 10 },
  immersiveQuickBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center' },
  immersiveMainActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  immersiveSkipBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(245,158,11,0.15)', justifyContent: 'center', alignItems: 'center' },
  immersiveDeliveredBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#10b981', borderRadius: 14, paddingVertical: 14 },
  immersiveDeliveredText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  immersiveFailedBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(239,68,68,0.15)', justifyContent: 'center', alignItems: 'center' },
  immersiveBottomMinimal: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.95)', paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  immersiveMinimalInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  immersiveMinimalStop: { fontSize: 14, fontWeight: '600', color: '#334155' },
  immersiveMinimalDelivered: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center' },
});
