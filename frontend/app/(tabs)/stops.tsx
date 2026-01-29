import React, { useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import DraggableFlatList, {
  ScaleDecorator,
  RenderItemParams,
} from 'react-native-draggable-flatlist';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore, Stop } from '../../src/store/stopsStore';

export default function StopsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { stops, loading, fetchStops, deleteStop, reorderStops } = useStopsStore();

  useEffect(() => {
    if (user) {
      fetchStops();
    }
  }, [user]);

  const handleDelete = (stop: Stop) => {
    Alert.alert(
      'Delete Stop',
      `Are you sure you want to delete "${stop.name || stop.address}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteStop(stop.id),
        },
      ]
    );
  };

  const handleDragEnd = useCallback(
    ({ data }: { data: Stop[] }) => {
      const stopIds = data.map((s) => s.id);
      reorderStops(stopIds);
    },
    [reorderStops]
  );

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return '#ef4444';
      case 'low':
        return '#6b7280';
      default:
        return '#3b82f6';
    }
  };

  const renderItem = useCallback(
    ({ item, drag, isActive, getIndex }: RenderItemParams<Stop>) => {
      const index = getIndex();
      return (
        <ScaleDecorator>
          <TouchableOpacity
            style={[
              styles.stopCard,
              isActive && styles.stopCardActive,
            ]}
            onLongPress={drag}
            delayLongPress={150}
            onPress={() => router.push({ pathname: '/stop-detail', params: { id: item.id } })}
          >
            <View style={styles.dragHandle}>
              <Ionicons name="menu" size={20} color="#64748b" />
            </View>
            
            <View
              style={[
                styles.stopNumber,
                { backgroundColor: getPriorityColor(item.priority) },
              ]}
            >
              <Text style={styles.stopNumberText}>{(index ?? 0) + 1}</Text>
            </View>

            <View style={styles.stopInfo}>
              <Text style={styles.stopName} numberOfLines={1}>
                {item.name || 'Unnamed Stop'}
              </Text>
              <Text style={styles.stopAddress} numberOfLines={1}>
                {item.address}
              </Text>
              <View style={styles.stopMeta}>
                <View style={styles.priorityBadge}>
                  <Ionicons
                    name={item.priority === 'high' ? 'flag' : 'flag-outline'}
                    size={12}
                    color={getPriorityColor(item.priority)}
                  />
                  <Text
                    style={[
                      styles.priorityText,
                      { color: getPriorityColor(item.priority) },
                    ]}
                  >
                    {item.priority}
                  </Text>
                </View>
                {item.time_window?.start && (
                  <View style={styles.timeWindow}>
                    <Ionicons name="time-outline" size={12} color="#94a3b8" />
                    <Text style={styles.timeText}>
                      {item.time_window.start}
                      {item.time_window.end ? ` - ${item.time_window.end}` : ''}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => handleDelete(item)}
            >
              <Ionicons name="trash-outline" size={20} color="#ef4444" />
            </TouchableOpacity>
          </TouchableOpacity>
        </ScaleDecorator>
      );
    },
    [router]
  );

  if (loading && stops.length === 0) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {stops.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="location-outline" size={64} color="#475569" />
          <Text style={styles.emptyTitle}>No Stops Added</Text>
          <Text style={styles.emptyText}>
            Add stops to create your delivery route
          </Text>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/add-stop')}
          >
            <Ionicons name="add" size={24} color="#fff" />
            <Text style={styles.addButtonText}>Add First Stop</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.importButton}
            onPress={() => router.push('/import')}
          >
            <Ionicons name="document" size={24} color="#3b82f6" />
            <Text style={styles.importButtonText}>Import from Excel</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={styles.header}>
            <Text style={styles.headerText}>
              Drag to reorder • Tap to edit
            </Text>
            <TouchableOpacity
              style={styles.importHeaderButton}
              onPress={() => router.push('/import')}
            >
              <Ionicons name="document" size={18} color="#3b82f6" />
              <Text style={styles.importHeaderText}>Import</Text>
            </TouchableOpacity>
          </View>
          <DraggableFlatList
            data={stops}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            onDragEnd={handleDragEnd}
            contentContainerStyle={styles.listContent}
          />
          <TouchableOpacity
            style={styles.fab}
            onPress={() => router.push('/add-stop')}
          >
            <Ionicons name="add" size={28} color="#fff" />
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0f172a',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    paddingBottom: 8,
  },
  headerText: {
    color: '#64748b',
    fontSize: 14,
  },
  importHeaderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  importHeaderText: {
    color: '#3b82f6',
    fontSize: 14,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    paddingBottom: 100,
  },
  stopCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  stopCardActive: {
    backgroundColor: '#334155',
    transform: [{ scale: 1.02 }],
  },
  dragHandle: {
    padding: 4,
    marginRight: 8,
  },
  stopNumber: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  stopNumberText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  stopInfo: {
    flex: 1,
  },
  stopName: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  stopAddress: {
    color: '#94a3b8',
    fontSize: 13,
    marginBottom: 6,
  },
  stopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  priorityText: {
    fontSize: 12,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  timeWindow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    color: '#94a3b8',
    fontSize: 12,
  },
  deleteButton: {
    padding: 8,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyTitle: {
    color: '#f8fafc',
    fontSize: 20,
    fontWeight: '600',
    marginTop: 16,
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82f6',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  importButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#3b82f6',
  },
  importButtonText: {
    color: '#3b82f6',
    fontSize: 16,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
});
