import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationLeg, LiveRoute, formatDistance, getManeuverIcon } from './types';

interface NavigationPanelProps {
  // State
  currentStep: any;
  currentSpeed: number;
  currentLeg: NavigationLeg | null;
  liveRoute: LiveRoute | null;
  currentStopNumber: number;
  totalStops: number;
  immersiveMode: boolean;
  voiceEnabled: boolean;
  mapStyle: 'streets' | 'satellite' | 'hybrid';
  isRerouting: boolean;
  undoHistory: any[];
  
  // Insets
  insets: { top: number; bottom: number };
  
  // Callbacks
  onStopNavigation: () => void;
  onToggleImmersive: () => void;
  onToggleVoice: () => void;
  onChangeMapStyle: () => void;
  onCallCustomer: () => void;
  onShareETA: () => void;
  onReroute: () => void;
  onUndo: () => void;
  onSkipStop: () => void;
  onMarkDelivered: () => void;
  onMarkFailed: () => void;
  getETA: () => string;
}

export const NavigationPanel: React.FC<NavigationPanelProps> = ({
  currentStep,
  currentSpeed,
  currentLeg,
  liveRoute,
  currentStopNumber,
  totalStops,
  immersiveMode,
  voiceEnabled,
  mapStyle,
  isRerouting,
  undoHistory,
  insets,
  onStopNavigation,
  onToggleImmersive,
  onToggleVoice,
  onChangeMapStyle,
  onCallCustomer,
  onShareETA,
  onReroute,
  onUndo,
  onSkipStop,
  onMarkDelivered,
  onMarkFailed,
  getETA,
}) => {
  return (
    <>
      {/* Minimal Floating Turn Instruction - Tap map to toggle full UI */}
      <TouchableOpacity 
        style={[styles.immersiveTurnBanner, { top: insets.top + 8 }]}
        onPress={onToggleImmersive}
        activeOpacity={0.9}
      >
        <View style={styles.immersiveManeuver}>
          <Ionicons 
            name={currentStep ? getManeuverIcon(currentStep.type, currentStep.modifier) as any : 'arrow-up'} 
            size={32} 
            color="#1d4ed8" 
          />
        </View>
        <View style={styles.immersiveTurnInfo}>
          <Text style={styles.immersiveTurnDistance}>
            {currentStep?.distance ? formatDistance(currentStep.distance) : '--'}
          </Text>
          <Text style={styles.immersiveTurnText} numberOfLines={1}>
            {currentStep?.instruction || 'Continue'}
          </Text>
        </View>
        <TouchableOpacity style={styles.immersiveExitBtn} onPress={onStopNavigation}>
          <Ionicons name="close" size={22} color="#ef4444" />
        </TouchableOpacity>
      </TouchableOpacity>

      {/* Floating Speed Display - Always visible */}
      <View style={[styles.immersiveSpeedDisplay, { top: insets.top + 80 }]}>
        <Text style={styles.immersiveSpeedValue}>{currentSpeed}</Text>
        <Text style={styles.immersiveSpeedUnit}>km/h</Text>
      </View>

      {/* Compact Stats Row - Only when not in immersive mode */}
      {!immersiveMode && (
        <View style={[styles.immersiveStatsRow, { top: insets.top + 80 }]}>
          <View style={styles.immersiveStatChip}>
            <Ionicons name="time-outline" size={14} color="#10b981" />
            <Text style={styles.immersiveStatText}>{getETA()}</Text>
          </View>
          <View style={styles.immersiveStatChip}>
            <Ionicons name="navigate-outline" size={14} color="#3b82f6" />
            <Text style={styles.immersiveStatText}>
              {liveRoute ? formatDistance(liveRoute.distance) : '--'}
            </Text>
          </View>
        </View>
      )}

      {/* Expandable Bottom Panel - Tap to expand */}
      {!immersiveMode ? (
        <View style={[styles.immersiveBottomFull, { paddingBottom: insets.bottom + 8 }]}>
          {/* Stop Info */}
          <View style={styles.immersiveStopRow}>
            <View style={styles.immersiveStopBadge}>
              <Text style={styles.immersiveStopNum}>{currentStopNumber}</Text>
              <Text style={styles.immersiveStopOf}>/{totalStops}</Text>
            </View>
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
              onPress={onChangeMapStyle}
            >
              <Ionicons 
                name={mapStyle === 'streets' ? 'map-outline' : mapStyle === 'satellite' ? 'earth' : 'globe-outline'} 
                size={20} 
                color={mapStyle === 'streets' ? '#64748b' : '#3b82f6'} 
              />
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.immersiveVoiceBtn}
              onPress={onToggleVoice}
            >
              <Ionicons 
                name={voiceEnabled ? "volume-high" : "volume-mute"} 
                size={20} 
                color={voiceEnabled ? "#3b82f6" : "#64748b"} 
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
            {currentLeg?.to_stop?.notes ? (
              <View style={[styles.immersiveDetailChip, { flex: 1 }]}>
                <Ionicons name="document-text-outline" size={14} color="#64748b" />
                <Text style={styles.immersiveDetailText} numberOfLines={1}>{currentLeg.to_stop.notes}</Text>
              </View>
            ) : null}
          </View>

          {/* Quick Actions */}
          <View style={styles.immersiveQuickRow}>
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
              style={[styles.immersiveQuickBtn, undoHistory.length === 0 && { opacity: 0.4 }]} 
              onPress={onUndo}
              disabled={undoHistory.length === 0}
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
        /* Minimal Bottom Bar - Just main action */
        <View style={[styles.immersiveBottomMinimal, { paddingBottom: insets.bottom + 8 }]}>
          <TouchableOpacity 
            style={styles.immersiveMinimalInfo} 
            onPress={onToggleImmersive}
          >
            <Text style={styles.immersiveMinimalStop}>
              Stop {currentStopNumber}/{totalStops}
            </Text>
            <Ionicons name="chevron-up" size={18} color="#64748b" />
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.immersiveMinimalDelivered} onPress={onMarkDelivered}>
            <Ionicons name="checkmark" size={26} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  immersiveTurnBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 20,
  },
  immersiveManeuver: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  immersiveTurnInfo: {
    flex: 1,
  },
  immersiveTurnDistance: {
    color: '#1d4ed8',
    fontSize: 13,
    fontWeight: '700',
  },
  immersiveTurnText: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '600',
  },
  immersiveExitBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  immersiveSpeedDisplay: {
    position: 'absolute',
    left: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 15,
  },
  immersiveSpeedValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0f172a',
  },
  immersiveSpeedUnit: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '600',
  },
  immersiveStatsRow: {
    position: 'absolute',
    right: 12,
    flexDirection: 'row',
    zIndex: 15,
  },
  immersiveStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 20,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
  },
  immersiveStatText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0f172a',
    marginLeft: 4,
  },
  immersiveBottomFull: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 20,
  },
  immersiveStopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  immersiveStopBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: '#3b82f6',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    marginRight: 12,
  },
  immersiveStopNum: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  immersiveStopOf: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.7)',
  },
  immersiveStopInfo: {
    flex: 1,
  },
  immersiveStopName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  immersiveStopAddress: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 2,
  },
  immersiveVoiceBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  immersiveDetailsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  immersiveDetailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f5f9',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 4,
  },
  immersiveDetailText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
    marginLeft: 4,
  },
  immersiveQuickRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 12,
  },
  immersiveQuickBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 8,
  },
  immersiveMainActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  immersiveSkipBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 2,
    borderColor: '#f59e0b',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  immersiveDeliveredBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 30,
  },
  immersiveDeliveredText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginLeft: 8,
  },
  immersiveFailedBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 2,
    borderColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 16,
  },
  immersiveBottomMinimal: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 20,
  },
  immersiveMinimalInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  immersiveMinimalStop: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
    marginRight: 6,
  },
  immersiveMinimalDelivered: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default NavigationPanel;
