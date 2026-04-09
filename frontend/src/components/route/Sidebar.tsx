import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Pressable,
  RefreshControl,
  Animated,
  FlatList,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Stop } from '../../store/stopsStore';
import { formatDistance, formatDuration, OptimizationHub, ViewMode } from './types';

const SIDEBAR_WIDTH = 320;
const COLLAPSED_WIDTH = 56;

interface SidebarProps {
  // State
  sidebarExpanded: boolean;
  stops: Stop[];
  completedCount: number;
  totalWeight: number;
  routeStats: { distance: number; duration: number } | null;
  optimizing: boolean;
  optimizationHubs: OptimizationHub[];
  stopsCollapsed: boolean;
  isDragMode: boolean;
  refreshing: boolean;
  currentLocation: any;
  viewMode: ViewMode;
  isRefineMode: boolean;
  
  // Animation values
  sidebarWidth: Animated.AnimatedInterpolation<number>;
  contentOpacity: Animated.AnimatedInterpolation<number>;
  
  // Insets
  insets: { top: number; bottom: number };
  
  // Callbacks
  toggleSidebar: () => void;
  onAddStop: () => void;
  onImport: () => void;
  onOptimize: () => void;
  onShowAlgorithmPicker: () => void;
  onBenchmark: () => void;
  onStartNavigation: () => void;
  onStopNavigation: () => void;
  onNewRoute: () => void;
  onClearHubs: () => void;
  onStopPress: (stop: Stop) => void;
  onProfilePress: () => void;
  onHistoryPress: () => void;
  onRefresh: () => void;
  onEnterRefineMode: () => void;
  setStopsCollapsed: (collapsed: boolean) => void;
  setIsDragMode: (mode: boolean) => void;
  getSuburbColor: (suburb?: string) => string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  sidebarExpanded,
  stops,
  completedCount,
  totalWeight,
  routeStats,
  optimizing,
  optimizationHubs,
  stopsCollapsed,
  isDragMode,
  refreshing,
  currentLocation,
  viewMode,
  isRefineMode,
  sidebarWidth,
  contentOpacity,
  insets,
  toggleSidebar,
  onAddStop,
  onImport,
  onOptimize,
  onShowAlgorithmPicker,
  onBenchmark,
  onStartNavigation,
  onStopNavigation,
  onNewRoute,
  onClearHubs,
  onStopPress,
  onProfilePress,
  onHistoryPress,
  onRefresh,
  onEnterRefineMode,
  setStopsCollapsed,
  setIsDragMode,
  getSuburbColor,
}) => {
  return (
    <Animated.View 
      style={[
        styles.sidebar,
        { 
          width: sidebarWidth,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 8,
        }
      ]}
    >
      {/* Sidebar Header */}
      <View style={styles.sidebarHeader}>
        <Animated.View style={{ opacity: contentOpacity, flex: 1 }}>
          {sidebarExpanded && (
            <Text style={styles.sidebarTitle}>PathPilot</Text>
          )}
        </Animated.View>
        <View style={styles.headerButtons}>
          {sidebarExpanded && (
            <TouchableOpacity 
              style={styles.profileButton} 
              onPress={onHistoryPress}
              data-testid="sidebar-history-btn"
            >
              <Ionicons name="time-outline" size={24} color="#64748b" />
            </TouchableOpacity>
          )}
          {sidebarExpanded && (
            <TouchableOpacity 
              style={styles.profileButton} 
              onPress={onProfilePress}
            >
              <Ionicons name="person-circle" size={24} color="#64748b" />
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            style={styles.toggleButton} 
            onPress={toggleSidebar}
          >
            <Ionicons 
              name={sidebarExpanded ? "chevron-back" : "chevron-forward"} 
              size={20} 
              color="#94a3b8" 
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Stats Summary */}
      <View style={styles.statsCompact}>
        <View style={styles.statCompactItem}>
          <View style={[styles.statCompactIcon, { backgroundColor: 'rgba(59, 130, 246, 0.2)' }]}>
            <Ionicons name="location" size={16} color="#3b82f6" />
          </View>
          <Animated.Text style={[styles.statCompactValue, { opacity: contentOpacity }]}>
            {sidebarExpanded ? stops.length : ''}
          </Animated.Text>
        </View>
        <View style={styles.statCompactItem}>
          <View style={[styles.statCompactIcon, { backgroundColor: 'rgba(16, 185, 129, 0.2)' }]}>
            <Ionicons name="checkmark-circle" size={16} color="#10b981" />
          </View>
          <Animated.Text style={[styles.statCompactValue, { opacity: contentOpacity }]}>
            {sidebarExpanded ? completedCount : ''}
          </Animated.Text>
        </View>
        <View style={styles.statCompactItem}>
          <View style={[styles.statCompactIcon, { backgroundColor: 'rgba(245, 158, 11, 0.2)' }]}>
            <Ionicons name="cube" size={16} color="#f59e0b" />
          </View>
          <Animated.Text style={[styles.statCompactValue, { opacity: contentOpacity }]}>
            {sidebarExpanded ? (totalWeight > 0 ? `${totalWeight.toFixed(1)} kg` : '0 kg') : ''}
          </Animated.Text>
        </View>
      </View>

      {/* Expanded Content */}
      <Animated.View style={[styles.expandedContent, { opacity: contentOpacity }]}>
        {sidebarExpanded && (
          <>
            {/* Route Stats */}
            <View style={styles.routeStats}>
              <View style={styles.routeStatRow}>
                <Ionicons name="navigate" size={14} color="#f59e0b" />
                <Text style={styles.routeStatText}>
                  {routeStats ? formatDistance(routeStats.distance) : '-- km'}
                </Text>
              </View>
              <View style={styles.routeStatRow}>
                <Ionicons name="time" size={14} color="#8b5cf6" />
                <Text style={styles.routeStatText}>
                  {routeStats ? formatDuration(routeStats.duration) : '-- min'}
                </Text>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={styles.sidebarActions}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={onAddStop}
              >
                <Ionicons name="add-circle" size={20} color="#3b82f6" />
                <Text style={styles.actionBtnText}>Add Stop</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionBtn}
                onPress={onImport}
              >
                <Ionicons name="cloud-upload" size={20} color="#8b5cf6" />
                <Text style={styles.actionBtnText}>Import</Text>
              </TouchableOpacity>

              {/* Optimize Button with Algorithm Selector */}
              <View style={styles.optimizeButtonContainer}>
                <TouchableOpacity
                  style={[styles.actionBtnPrimary, styles.optimizeMainBtn, (stops.length < 2 || optimizing) && styles.actionBtnDisabled]}
                  onPress={onOptimize}
                  disabled={stops.length < 2 || optimizing}
                >
                  {optimizing ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={20} color="#fff" />
                      {currentLocation && (
                        <Ionicons name="location" size={14} color="#86efac" style={{ marginLeft: -4, marginRight: 2 }} />
                      )}
                    </>
                  )}
                  <Text style={styles.actionBtnPrimaryText}>
                    {optimizing ? 'Optimizing...' : 'Optimize'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.algorithmPickerBtn, (stops.length < 2 || optimizing) && styles.actionBtnDisabled]}
                  onPress={onShowAlgorithmPicker}
                  disabled={stops.length < 2 || optimizing}
                  testID="algorithm-picker-dropdown"
                >
                  <Ionicons name="chevron-down" size={16} color="#fff" />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.actionBtn, stops.length < 2 && styles.actionBtnDisabled]}
                onPress={onBenchmark}
                disabled={stops.length < 2}
                data-testid="benchmark-btn"
              >
                <Ionicons name="speedometer" size={20} color="#818cf8" />
                <Text style={styles.actionBtnText}>Benchmark</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtnStart, stops.length < 2 && styles.actionBtnDisabled]}
                onPress={onStartNavigation}
                disabled={stops.length < 2}
              >
                <Ionicons name="navigate" size={20} color="#fff" />
                <Text style={styles.actionBtnPrimaryText}>Start</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtnNewRoute, stops.length === 0 && styles.actionBtnDisabled]}
                onPress={onNewRoute}
                disabled={stops.length === 0}
              >
                <Ionicons name="refresh" size={20} color="#ef4444" />
                <Text style={styles.actionBtnNewRouteText}>New Route</Text>
              </TouchableOpacity>

              {/* Clear Hubs Button - Only show when hubs exist */}
              {optimizationHubs.length > 0 && (
                <TouchableOpacity
                  style={styles.actionBtnClearHubs}
                  onPress={onClearHubs}
                >
                  <Ionicons name="pin" size={18} color="#ef4444" />
                  <Text style={styles.actionBtnClearHubsText}>Clear {optimizationHubs.length} Hub{optimizationHubs.length > 1 ? 's' : ''}</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Hub Hint - Show when no hubs */}
            {optimizationHubs.length === 0 && stops.length >= 2 && !isRefineMode && (
              <View style={styles.hubHintContainer}>
                <Ionicons name="information-circle-outline" size={14} color="#6b7280" />
                <Text style={styles.hubHintText}>Long-press map to add optimization waypoints</Text>
              </View>
            )}

            {/* Stops List */}
            <View style={styles.stopsSection}>
              <TouchableOpacity 
                style={styles.stopsSectionHeader}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setStopsCollapsed(!stopsCollapsed);
                }}
                activeOpacity={0.7}
              >
                <Ionicons 
                  name={stopsCollapsed ? "chevron-forward" : "chevron-down"} 
                  size={16} 
                  color="#64748b" 
                />
                <Text style={styles.stopsSectionTitle}>Stops</Text>
                <Text style={styles.stopsCount}>{stops.length}</Text>
                <View style={{ flex: 1 }} />
                <TouchableOpacity 
                  style={[styles.reorderToggle, isDragMode && styles.reorderToggleActive]}
                  onPress={(e) => {
                    e.stopPropagation();
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setIsDragMode(!isDragMode);
                  }}
                >
                  <Ionicons 
                    name={isDragMode ? "checkmark" : "reorder-three"} 
                    size={18} 
                    color={isDragMode ? "#10b981" : "#64748b"} 
                  />
                </TouchableOpacity>
              </TouchableOpacity>
              
              {stops.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="location-outline" size={32} color="#475569" />
                  <Text style={styles.emptyStateText}>No stops yet</Text>
                </View>
              ) : isDragMode ? (
                <View style={styles.dragListContainer}>
                  <Text style={styles.dragHint}>Drag mode temporarily unavailable</Text>
                  <FlatList
                    data={stops}
                    keyExtractor={(item) => item.id}
                    renderItem={({ item, index }) => (
                      <Pressable
                        style={[styles.stopItem, item.completed && styles.stopItemCompleted]}
                        onPress={() => onStopPress(item)}
                      >
                        <View style={[styles.stopIndex, item.completed && styles.stopIndexCompleted]}>
                          {item.completed ? (
                            <Ionicons name="checkmark" size={14} color="#fff" />
                          ) : (
                            <Text style={styles.stopIndexText}>{index + 1}</Text>
                          )}
                        </View>
                        <View style={styles.stopInfo}>
                          <Text style={[styles.stopName, item.completed && styles.stopNameCompleted]} numberOfLines={2}>
                            {item.address}
                          </Text>
                          {item.geocode_metadata?.geocode_needs_fix ? (
                            <View style={styles.stopNeedsFixBadge} testID={`stop-needs-geocode-fix-badge-${item.id}`}>
                              <Ionicons name="warning-outline" size={12} color="#f59e0b" />
                              <Text style={styles.stopNeedsFixBadgeText}>Needs fix</Text>
                            </View>
                          ) : null}
                        </View>
                      </Pressable>
                    )}
                    contentContainerStyle={styles.stopsList}
                  />
                </View>
              ) : (
                <ScrollView 
                  style={styles.stopsList}
                  showsVerticalScrollIndicator={false}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={onRefresh}
                      tintColor="#3b82f6"
                      colors={['#3b82f6']}
                    />
                  }
                >
                  {stops.map((stop, index) => (
                    <Pressable
                      key={stop.id}
                      style={({ pressed }) => [
                        styles.stopItem,
                        stop.completed && styles.stopItemCompleted,
                        pressed && styles.stopItemPressed,
                      ]}
                      onPress={() => onStopPress(stop)}
                    >
                      <View style={[
                        styles.stopIndex,
                        stop.completed && styles.stopIndexCompleted,
                        !stop.completed && { backgroundColor: getSuburbColor(stop.suburb) },
                      ]}>
                        {stop.completed ? (
                          <Ionicons name="checkmark" size={14} color="#fff" />
                        ) : (
                          <Text style={styles.stopIndexText}>{index + 1}</Text>
                        )}
                      </View>
                      
                      <View style={styles.stopInfo}>
                        <Text 
                          style={[styles.stopName, stop.completed && styles.stopNameCompleted]} 
                          numberOfLines={2}
                        >
                          {stop.address}
                        </Text>
                        {stop.geocode_metadata?.geocode_needs_fix ? (
                          <View style={styles.stopNeedsFixBadge} testID={`stop-needs-geocode-fix-badge-${stop.id}`}>
                            <Ionicons name="warning-outline" size={12} color="#f59e0b" />
                            <Text style={styles.stopNeedsFixBadgeText}>Needs fix</Text>
                          </View>
                        ) : null}
                        {stop.weight && (
                          <Text style={styles.stopWeight}>
                            {stop.weight} kg
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
          </>
        )}
      </Animated.View>

      {/* Collapsed Quick Actions */}
      {!sidebarExpanded && (
        <View style={styles.collapsedActions}>
          <TouchableOpacity style={styles.collapsedBtn} onPress={onAddStop}>
            <Ionicons name="add" size={22} color="#3b82f6" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.collapsedBtn} onPress={onImport}>
            <Ionicons name="cloud-upload-outline" size={22} color="#8b5cf6" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.collapsedBtn, stops.length < 2 && styles.collapsedBtnDisabled]}
            onPress={onOptimize}
            disabled={stops.length < 2 || optimizing}
          >
            <Ionicons name="sparkles" size={22} color="#f59e0b" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.collapsedBtn, stops.length < 2 && styles.collapsedBtnDisabled]}
            onPress={onBenchmark}
            disabled={stops.length < 2}
          >
            <Ionicons name="speedometer" size={22} color="#818cf8" />
          </TouchableOpacity>
          {viewMode === 'planning' ? (
            <TouchableOpacity
              style={[styles.collapsedBtnStart, stops.length < 2 && styles.collapsedBtnDisabled]}
              onPress={onStartNavigation}
              disabled={stops.length < 2}
            >
              <Ionicons name="navigate" size={22} color="#fff" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.collapsedBtnStop} onPress={onStopNavigation}>
              <Ionicons name="stop" size={22} color="#fff" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.collapsedBtnNewRoute}
            onPress={onNewRoute}
          >
            <Ionicons name="refresh" size={22} color="#ef4444" />
          </TouchableOpacity>
        </View>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  sidebar: {
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
    zIndex: 10,
  },
  sidebarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  sidebarTitle: {
    color: '#0f172a',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  toggleButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileButton: {
    padding: 4,
  },
  statsCompact: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  statCompactItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCompactIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.06)',
  },
  statCompactValue: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
  },
  expandedContent: {
    flex: 1,
  },
  routeStats: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  routeStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  routeStatText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '600',
  },
  sidebarActions: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 8,
  },
  actionBtnText: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  actionBtnStart: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 8,
  },
  actionBtnNewRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  actionBtnNewRouteText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: '500',
    marginLeft: 6,
  },
  actionBtnClearHubs: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    marginTop: 8,
  },
  actionBtnClearHubsText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 6,
  },
  hubHintContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 8,
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    marginHorizontal: 12,
  },
  hubHintText: {
    color: '#6b7280',
    fontSize: 11,
    flex: 1,
    marginLeft: 6,
  },
  actionBtnPrimaryText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  actionBtnDisabled: {
    opacity: 0.5,
  },
  optimizeButtonContainer: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    marginBottom: 8,
  },
  optimizeMainBtn: {
    flex: 1,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
  },
  algorithmPickerBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopsSection: {
    flex: 1,
    paddingTop: 12,
  },
  stopsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  stopsSectionTitle: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginLeft: 6,
  },
  stopsCount: {
    color: '#3b82f6',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  stopsList: {
    flex: 1,
    paddingHorizontal: 8,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyStateText: {
    color: '#64748b',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 12,
  },
  stopItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  stopItemCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  stopItemPressed: {
    backgroundColor: '#e2e8f0',
  },
  stopIndex: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    paddingHorizontal: 6,
  },
  stopIndexCompleted: {
    backgroundColor: '#10b981',
  },
  stopIndexText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  stopInfo: {
    flex: 1,
  },
  stopName: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
  },
  stopNameCompleted: {
    color: '#64748b',
    textDecorationLine: 'line-through',
  },
  stopWeight: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  stopNeedsFixBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 6,
  },
  stopNeedsFixBadgeText: {
    marginLeft: 4,
    color: '#b45309',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  dragListContainer: {
    flex: 1,
  },
  dragHint: {
    color: '#64748b',
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 8,
  },
  reorderToggle: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reorderToggleActive: {
    backgroundColor: '#d1fae5',
    borderColor: '#10b981',
  },
  collapsedActions: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  collapsedBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  collapsedBtnStart: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  collapsedBtnStop: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  collapsedBtnDisabled: {
    opacity: 0.4,
  },
  collapsedBtnNewRoute: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
});

export default Sidebar;
