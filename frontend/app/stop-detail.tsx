import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Linking,
  Platform,
  Alert,
  Dimensions,
  Share,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useStopsStore, Stop } from '../src/store/stopsStore';
import { stopPinNumber } from '../src/utils/stopPinNumber';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function StopDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { stops, completeStop, uncompleteStop, deleteStop, setPendingNavTarget } = useStopsStore();
  
  const stop = stops.find((s) => s.id === id);
  const stopIndex = stops.findIndex((s) => s.id === id);
  // Map-pin sprite uses `stop-${order}`, so the pin label = order + 1.
  // Shared helper keeps this detail view in lock-step with the bottom-sheet
  // badge, resume toast, and jump-menu — all driven off immutable DB `order`
  // rather than volatile array positions.
  const stopNumber = stopPinNumber(stop);

  if (!stop) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <View style={styles.errorIcon}>
            <Ionicons name="alert-circle" size={48} color="#ef4444" />
          </View>
          <Text style={styles.errorText}>Stop not found</Text>
          <TouchableOpacity style={styles.errorButton} onPress={() => router.back()}>
            <Text style={styles.errorButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return '#ef4444';
      case 'low': return '#6b7280';
      default: return '#3b82f6';
    }
  };

  const getPriorityBgColor = (priority: string) => {
    switch (priority) {
      case 'high': return 'rgba(239, 68, 68, 0.15)';
      case 'low': return 'rgba(107, 114, 128, 0.15)';
      default: return 'rgba(59, 130, 246, 0.15)';
    }
  };

  const handleComplete = async () => {
    Haptics.notificationAsync(
      stop.completed 
        ? Haptics.NotificationFeedbackType.Warning 
        : Haptics.NotificationFeedbackType.Success
    );
    if (stop.completed) {
      await uncompleteStop(stop.id);
    } else {
      await completeStop(stop.id);
    }
  };

  const handleOpenInMaps = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Hand-off to the map tab's in-app navigation cockpit. We DON'T launch
    // an external maps app — the whole point of this screen-class is that
    // navigation happens in-house (turn-by-turn, swipe-to-deliver,
    // service-time telemetry, geofence arrival). Setting the global
    // intent + popping back to the map tab is the cleanest cross-screen
    // hand-off: the map tab is already mounted (it's a tab) and watches
    // the intent via the stops-store subscription, so it fires the same
    // single-stop nav flow the on-map marker modal uses.
    setPendingNavTarget(stop.id);
    router.replace('/(tabs)');
  };

  const handleShare = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Share.share({
        message: `📍 ${stop.name || 'Delivery Stop'}\n${stop.address}${stop.notes ? `\nNotes: ${stop.notes}` : ''}`,
        title: 'Share Stop Details',
      });
    } catch (error) {
      console.error('Share error:', error);
    }
  };

  const handleDelete = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Delete Stop',
      `Are you sure you want to delete "${stop.name || 'this stop'}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            await deleteStop(stop.id);
            router.back();
          }
        },
      ]
    );
  };

  const handleEdit = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: '/edit-stop', params: { id: stop.id } });
  };

  const handleBack = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity 
          style={styles.headerButton} 
          onPress={handleBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={24} color="#f8fafc" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Stop #{stopNumber}</Text>
        <TouchableOpacity 
          style={styles.headerButton} 
          onPress={handleEdit}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="create-outline" size={22} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      <ScrollView 
        style={styles.content}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
      >
        {/* Main Card */}
        <View style={[styles.mainCard, stop.completed && styles.mainCardCompleted]}>
          {/* Status Badge */}
          <View style={styles.cardHeader}>
            <View style={[styles.stopBadge, { backgroundColor: stop.completed ? '#10b981' : '#3b82f6' }]}>
              {stop.completed ? (
                <Ionicons name="checkmark" size={24} color="#fff" />
              ) : (
                <Text style={styles.stopBadgeText}>{stopNumber}</Text>
              )}
            </View>
            
            <View style={styles.statusBadges}>
              {stop.completed && (
                <View style={styles.completedBadge}>
                  <Ionicons name="checkmark-circle" size={16} color="#10b981" />
                  <Text style={styles.completedBadgeText}>Completed</Text>
                </View>
              )}
            </View>
          </View>

          {/* Stop Name & Address */}
          <Text style={styles.stopName}>{stop.name || 'Unnamed Stop'}</Text>
          <Text style={styles.stopAddress}>{stop.address}</Text>

          {/* Quick Actions */}
          <View style={styles.quickActions}>
            <TouchableOpacity 
              style={styles.quickAction} 
              onPress={handleOpenInMaps}
              activeOpacity={0.7}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: 'rgba(59, 130, 246, 0.15)' }]}>
                <Ionicons name="navigate" size={22} color="#3b82f6" />
              </View>
              <Text style={styles.quickActionText}>Navigate</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.quickAction} 
              onPress={handleShare}
              activeOpacity={0.7}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
                <Ionicons name="share-outline" size={22} color="#8b5cf6" />
              </View>
              <Text style={styles.quickActionText}>Share</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.quickAction} 
              onPress={handleComplete}
              activeOpacity={0.7}
            >
              <View style={[
                styles.quickActionIcon, 
                { backgroundColor: stop.completed ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.15)' }
              ]}>
                <Ionicons 
                  name={stop.completed ? "refresh" : "checkmark-circle"} 
                  size={22} 
                  color={stop.completed ? "#f59e0b" : "#10b981"} 
                />
              </View>
              <Text style={styles.quickActionText}>{stop.completed ? 'Undo' : 'Complete'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Details Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            <Ionicons name="information-circle" size={14} color="#64748b" /> DETAILS
          </Text>
          
          {/* Time Window */}
          {stop.time_window && (stop.time_window.start || stop.time_window.end) && (
            <View style={styles.detailCard}>
              <View style={[styles.detailIcon, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
                <Ionicons name="time" size={20} color="#f59e0b" />
              </View>
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Time Window</Text>
                <Text style={styles.detailValue}>
                  {stop.time_window.start || 'Any time'} – {stop.time_window.end || 'Any time'}
                </Text>
              </View>
            </View>
          )}

          {/* Weight */}
          {stop.weight && (
            <View style={styles.detailCard}>
              <View style={[styles.detailIcon, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
                <Ionicons name="scale" size={20} color="#8b5cf6" />
              </View>
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Package Weight</Text>
                <Text style={styles.detailValue}>{stop.weight} kg</Text>
              </View>
            </View>
          )}

          {/* Quantity */}
          {stop.quantity && (
            <View style={styles.detailCard}>
              <View style={[styles.detailIcon, { backgroundColor: 'rgba(236, 72, 153, 0.15)' }]}>
                <Ionicons name="cube" size={20} color="#ec4899" />
              </View>
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Items Count</Text>
                <Text style={styles.detailValue}>{stop.quantity} items</Text>
              </View>
            </View>
          )}

          {/* Coordinates */}
          <View style={styles.detailCard}>
            <View style={[styles.detailIcon, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
              <Ionicons name="location" size={20} color="#10b981" />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>GPS Coordinates</Text>
              <Text style={styles.detailValue}>
                {stop.latitude.toFixed(6)}, {stop.longitude.toFixed(6)}
              </Text>
            </View>
          </View>
        </View>

        {/* Notes Section */}
        {stop.notes && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="document-text" size={14} color="#64748b" /> DELIVERY NOTES
            </Text>
            <View style={styles.notesCard}>
              <Text style={styles.notesText}>{stop.notes}</Text>
            </View>
          </View>
        )}

        {/* Delete Button */}
        <TouchableOpacity 
          style={styles.deleteButton} 
          onPress={handleDelete}
          activeOpacity={0.7}
        >
          <Ionicons name="trash-outline" size={20} color="#ef4444" />
          <Text style={styles.deleteText}>Delete Stop</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Bottom Action Bar */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity 
          style={[styles.bottomButton, stop.completed && styles.bottomButtonSecondary]}
          onPress={handleComplete}
          activeOpacity={0.8}
        >
          <Ionicons 
            name={stop.completed ? "refresh" : "checkmark-circle"} 
            size={22} 
            color="#fff" 
          />
          <Text style={styles.bottomButtonText}>
            {stop.completed ? 'Mark as Incomplete' : 'Mark as Complete'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  headerButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 22,
    backgroundColor: '#1e293b',
  },
  headerTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '700',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  mainCard: {
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  mainCardCompleted: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16, 185, 129, 0.05)',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  stopBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopBadgeText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '700',
  },
  statusBadges: {
    flexDirection: 'row',
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  completedBadgeText: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: '600',
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  priorityBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  stopName: {
    color: '#f8fafc',
    fontSize: 26,
    fontWeight: '700',
    marginBottom: 8,
  },
  stopAddress: {
    color: '#94a3b8',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingTop: 16,
  },
  quickAction: {
    alignItems: 'center',
    minWidth: 80,
  },
  quickActionIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickActionText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '500',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  detailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  detailIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  detailContent: {
    flex: 1,
  },
  detailLabel: {
    color: '#64748b',
    fontSize: 12,
    marginBottom: 4,
  },
  detailValue: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
  },
  notesCard: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 18,
    borderLeftWidth: 4,
    borderLeftColor: '#3b82f6',
  },
  notesText: {
    color: '#e2e8f0',
    fontSize: 15,
    lineHeight: 24,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingVertical: 16,
    borderRadius: 16,
    marginTop: 8,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  deleteText: {
    color: '#ef4444',
    fontSize: 16,
    fontWeight: '600',
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 16,
    backgroundColor: '#0f172a',
    borderTopWidth: 1,
    borderTopColor: '#1e293b',
  },
  bottomButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 18,
    borderRadius: 16,
  },
  bottomButtonSecondary: {
    backgroundColor: '#f59e0b',
  },
  bottomButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  errorIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  errorText: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 20,
  },
  errorButton: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 12,
  },
  errorButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
