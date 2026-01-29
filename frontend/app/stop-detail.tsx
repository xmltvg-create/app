import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Linking,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStopsStore, Stop } from '../src/store/stopsStore';

export default function StopDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { stops, completeStop, uncompleteStop, deleteStop } = useStopsStore();
  
  const stop = stops.find((s) => s.id === id);
  const stopIndex = stops.findIndex((s) => s.id === id);

  if (!stop) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Stop not found</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.backLink}>Go Back</Text>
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

  const handleComplete = async () => {
    if (stop.completed) {
      await uncompleteStop(stop.id);
    } else {
      await completeStop(stop.id);
    }
  };

  const handleOpenInMaps = () => {
    const url = Platform.select({
      ios: `maps:0,0?q=${stop.latitude},${stop.longitude}`,
      android: `geo:0,0?q=${stop.latitude},${stop.longitude}(${stop.name || 'Stop'})`,
      default: `https://www.google.com/maps/search/?api=1&query=${stop.latitude},${stop.longitude}`,
    });
    if (url) Linking.openURL(url);
  };

  const handleDelete = async () => {
    await deleteStop(stop.id);
    router.back();
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={28} color="#f8fafc" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Stop Details</Text>
        <TouchableOpacity onPress={() => router.push({ pathname: '/edit-stop', params: { id: stop.id } })}>
          <Ionicons name="create-outline" size={24} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content}>
        {/* Stop Card */}
        <View style={[styles.card, stop.completed && styles.cardCompleted]}>
          <View style={styles.cardHeader}>
            <View style={[styles.stopNumber, { backgroundColor: getPriorityColor(stop.priority) }]}>
              <Text style={styles.stopNumberText}>{stopIndex + 1}</Text>
            </View>
            {stop.completed && (
              <View style={styles.completedBadge}>
                <Ionicons name="checkmark-circle" size={20} color="#10b981" />
                <Text style={styles.completedText}>Completed</Text>
              </View>
            )}
          </View>

          <Text style={styles.stopName}>{stop.name || 'Unnamed Stop'}</Text>
          <Text style={styles.stopAddress}>{stop.address}</Text>

          {/* Quick Actions */}
          <View style={styles.quickActions}>
            <TouchableOpacity style={styles.actionButton} onPress={handleOpenInMaps}>
              <Ionicons name="navigate" size={20} color="#3b82f6" />
              <Text style={styles.actionText}>Directions</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[styles.actionButton, stop.completed && styles.actionButtonCompleted]} 
              onPress={handleComplete}
            >
              <Ionicons 
                name={stop.completed ? "checkmark-circle" : "checkmark-circle-outline"} 
                size={20} 
                color={stop.completed ? "#10b981" : "#3b82f6"} 
              />
              <Text style={[styles.actionText, stop.completed && styles.actionTextCompleted]}>
                {stop.completed ? 'Done' : 'Complete'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Details Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Details</Text>
          
          <View style={styles.detailRow}>
            <View style={styles.detailIcon}>
              <Ionicons name="flag" size={20} color={getPriorityColor(stop.priority)} />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Priority</Text>
              <Text style={[styles.detailValue, { color: getPriorityColor(stop.priority) }]}>
                {stop.priority.charAt(0).toUpperCase() + stop.priority.slice(1)}
              </Text>
            </View>
          </View>

          {stop.time_window && (stop.time_window.start || stop.time_window.end) && (
            <View style={styles.detailRow}>
              <View style={styles.detailIcon}>
                <Ionicons name="time" size={20} color="#f59e0b" />
              </View>
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Time Window</Text>
                <Text style={styles.detailValue}>
                  {stop.time_window.start || 'Any'} - {stop.time_window.end || 'Any'}
                </Text>
              </View>
            </View>
          )}

          {stop.weight && (
            <View style={styles.detailRow}>
              <View style={styles.detailIcon}>
                <Ionicons name="scale" size={20} color="#8b5cf6" />
              </View>
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Weight</Text>
                <Text style={styles.detailValue}>{stop.weight} kg</Text>
              </View>
            </View>
          )}

          {stop.quantity && (
            <View style={styles.detailRow}>
              <View style={styles.detailIcon}>
                <Ionicons name="cube" size={20} color="#ec4899" />
              </View>
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Quantity</Text>
                <Text style={styles.detailValue}>{stop.quantity} items</Text>
              </View>
            </View>
          )}

          <View style={styles.detailRow}>
            <View style={styles.detailIcon}>
              <Ionicons name="location" size={20} color="#10b981" />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Coordinates</Text>
              <Text style={styles.detailValue}>
                {stop.latitude.toFixed(6)}, {stop.longitude.toFixed(6)}
              </Text>
            </View>
          </View>
        </View>

        {/* Notes Section */}
        {stop.notes && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <View style={styles.notesCard}>
              <Text style={styles.notesText}>{stop.notes}</Text>
            </View>
          </View>
        )}

        {/* Delete Button */}
        <TouchableOpacity style={styles.deleteButton} onPress={handleDelete}>
          <Ionicons name="trash-outline" size={20} color="#ef4444" />
          <Text style={styles.deleteText}>Delete Stop</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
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
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  headerTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  cardCompleted: {
    borderWidth: 2,
    borderColor: '#10b981',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  stopNumber: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopNumberText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
  },
  completedText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
  stopName: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  stopAddress: {
    color: '#94a3b8',
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 20,
  },
  quickActions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  actionButtonCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  actionText: {
    color: '#3b82f6',
    fontSize: 16,
    fontWeight: '600',
  },
  actionTextCompleted: {
    color: '#10b981',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    color: '#64748b',
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
  },
  detailIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  detailContent: {
    flex: 1,
  },
  detailLabel: {
    color: '#64748b',
    fontSize: 12,
    marginBottom: 2,
  },
  detailValue: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '500',
  },
  notesCard: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
  },
  notesText: {
    color: '#e2e8f0',
    fontSize: 14,
    lineHeight: 22,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 20,
    marginBottom: 40,
    gap: 8,
  },
  deleteText: {
    color: '#ef4444',
    fontSize: 16,
    fontWeight: '600',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 16,
    marginBottom: 16,
  },
  backLink: {
    color: '#3b82f6',
    fontSize: 16,
  },
});
