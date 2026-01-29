import React, { useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Animated,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Swipeable, GestureHandlerRootView } from 'react-native-gesture-handler';
import DraggableFlatList, {
  ScaleDecorator,
  RenderItemParams,
} from 'react-native-draggable-flatlist';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore, Stop } from '../../src/store/stopsStore';

export default function StopsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { stops, loading, fetchStops, deleteStop, reorderStops, completeStop, uncompleteStop } = useStopsStore();
  const [refreshing, setRefreshing] = React.useState(false);
  const swipeableRefs = useRef<Map<string, Swipeable>>(new Map());

  useEffect(() => {
    if (user) {
      fetchStops();
    }
  }, [user]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchStops();
    setRefreshing(false);
  }, [fetchStops]);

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

  const handleComplete = async (stop: Stop) => {
    const ref = swipeableRefs.current.get(stop.id);
    ref?.close();
    
    if (stop.completed) {
      await uncompleteStop(stop.id);
    } else {
      await completeStop(stop.id);
    }
  };

  const handleSwipeDelete = (stop: Stop) => {
    const ref = swipeableRefs.current.get(stop.id);
    ref?.close();
    handleDelete(stop);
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

  const getPriorityBgColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'rgba(239, 68, 68, 0.15)';
      case 'low':
        return 'rgba(107, 114, 128, 0.15)';
      default:
        return 'rgba(59, 130, 246, 0.15)';
    }
  };

  const renderLeftActions = (stop: Stop, progress: Animated.AnimatedInterpolation<number>) => {
    const trans = progress.interpolate({
      inputRange: [0, 1],
      outputRange: [-100, 0],
    });
    
    return (
      <Animated.View style={[styles.swipeAction, styles.swipeComplete, { transform: [{ translateX: trans }] }]}>
        <TouchableOpacity 
          style={styles.swipeButton}
          onPress={() => handleComplete(stop)}
        >
          <Ionicons 
            name={stop.completed ? "refresh" : "checkmark-circle"} 
            size={28} 
            color="#fff" 
          />
          <Text style={styles.swipeText}>
            {stop.completed ? 'Undo' : 'Done'}
          </Text>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  const renderRightActions = (stop: Stop, progress: Animated.AnimatedInterpolation<number>) => {
    const trans = progress.interpolate({
      inputRange: [0, 1],
      outputRange: [100, 0],
    });
    
    return (
      <Animated.View style={[styles.swipeAction, styles.swipeDelete, { transform: [{ translateX: trans }] }]}>
        <TouchableOpacity 
          style={styles.swipeButton}
          onPress={() => handleSwipeDelete(stop)}
        >
          <Ionicons name="trash" size={28} color="#fff" />
          <Text style={styles.swipeText}>Delete</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  const renderItem = useCallback(
    ({ item, drag, isActive, getIndex }: RenderItemParams<Stop>) => {
      const index = getIndex();
      
      return (
        <ScaleDecorator>
          <Swipeable
            ref={(ref) => {
              if (ref) {
                swipeableRefs.current.set(item.id, ref);
              }
            }}
            renderLeftActions={(progress) => renderLeftActions(item, progress)}
            renderRightActions={(progress) => renderRightActions(item, progress)}
            leftThreshold={40}
            rightThreshold={40}
            friction={2}
          >
            <TouchableOpacity
              style={[
                styles.stopCard,
                isActive && styles.stopCardActive,
                item.completed && styles.stopCardCompleted,
              ]}
              onLongPress={drag}
              delayLongPress={150}
              onPress={() => router.push({ pathname: '/stop-detail', params: { id: item.id } })}
              activeOpacity={0.8}
            >
              {/* Drag Handle */}
              <View style={styles.dragHandle}>
                <Ionicons name="menu" size={20} color="#64748b" />
              </View>
              
              {/* Stop Number */}
              <View
                style={[
                  styles.stopNumber,
                  { backgroundColor: item.completed ? '#10b981' : getPriorityColor(item.priority) },
                ]}
              >
                {item.completed ? (
                  <Ionicons name="checkmark" size={18} color="#fff" />
                ) : (
                  <Text style={styles.stopNumberText}>{(index ?? 0) + 1}</Text>
                )}
              </View>

              {/* Stop Info */}
              <View style={styles.stopInfo}>
                <View style={styles.stopNameRow}>
                  <Text style={[styles.stopName, item.completed && styles.textCompleted]} numberOfLines={1}>
                    {item.name || 'Unnamed Stop'}
                  </Text>
                  {item.priority === 'high' && !item.completed && (
                    <View style={[styles.priorityTag, { backgroundColor: getPriorityBgColor(item.priority) }]}>
                      <Ionicons name="flag" size={10} color={getPriorityColor(item.priority)} />
                      <Text style={[styles.priorityTagText, { color: getPriorityColor(item.priority) }]}>
                        HIGH
                      </Text>
                    </View>
                  )}
                </View>
                
                <Text style={[styles.stopAddress, item.completed && styles.textCompleted]} numberOfLines={1}>
                  {item.address}
                </Text>
                
                {/* Meta Info Row */}
                <View style={styles.metaRow}>
                  {/* Time Window */}
                  {item.time_window?.start && (
                    <View style={styles.metaItem}>
                      <Ionicons name="time-outline" size={12} color="#64748b" />
                      <Text style={styles.metaText}>
                        {item.time_window.start}{item.time_window.end ? `-${item.time_window.end}` : ''}
                      </Text>
                    </View>
                  )}
                  
                  {/* Weight */}
                  {item.weight && (
                    <View style={styles.metaItem}>
                      <Ionicons name="scale-outline" size={12} color="#64748b" />
                      <Text style={styles.metaText}>{item.weight}kg</Text>
                    </View>
                  )}
                  
                  {/* Quantity */}
                  {item.quantity && (
                    <View style={styles.metaItem}>
                      <Ionicons name="cube-outline" size={12} color="#64748b" />
                      <Text style={styles.metaText}>×{item.quantity}</Text>
                    </View>
                  )}
                  
                  {/* Notes indicator */}
                  {item.notes && (
                    <View style={styles.metaItem}>
                      <Ionicons name="document-text-outline" size={12} color="#64748b" />
                    </View>
                  )}
                </View>
              </View>

              {/* Chevron */}
              <View style={styles.chevron}>
                <Ionicons name="chevron-forward" size={20} color="#475569" />
              </View>
            </TouchableOpacity>
          </Swipeable>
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

  const completedCount = stops.filter(s => s.completed).length;

  return (
    <GestureHandlerRootView style={styles.container}>
      {stops.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIcon}>
            <Ionicons name="location-outline" size={48} color="#64748b" />
          </View>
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
          {/* Header with stats */}
          <View style={styles.header}>
            <View style={styles.headerStats}>
              <View style={styles.statBadge}>
                <Text style={styles.statNumber}>{stops.length}</Text>
                <Text style={styles.statLabel}>Total</Text>
              </View>
              <View style={[styles.statBadge, styles.statBadgeSuccess]}>
                <Text style={[styles.statNumber, styles.statNumberSuccess]}>{completedCount}</Text>
                <Text style={styles.statLabel}>Done</Text>
              </View>
              <View style={styles.statBadge}>
                <Text style={styles.statNumber}>{stops.length - completedCount}</Text>
                <Text style={styles.statLabel}>Left</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.importHeaderButton}
              onPress={() => router.push('/import')}
            >
              <Ionicons name="cloud-upload-outline" size={18} color="#3b82f6" />
            </TouchableOpacity>
          </View>

          {/* Swipe hint */}
          <View style={styles.swipeHint}>
            <Ionicons name="swap-horizontal" size={14} color="#64748b" />
            <Text style={styles.swipeHintText}>Swipe to complete or delete • Long press to drag</Text>
          </View>

          {/* Draggable List */}
          <DraggableFlatList
            data={stops}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            onDragEnd={handleDragEnd}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#3b82f6"
                colors={['#3b82f6']}
              />
            }
          />

          {/* FAB */}
          <TouchableOpacity
            style={styles.fab}
            onPress={() => router.push('/add-stop')}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={28} color="#fff" />
          </TouchableOpacity>
        </>
      )}
    </GestureHandlerRootView>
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
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerStats: {
    flexDirection: 'row',
    gap: 12,
  },
  statBadge: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    minWidth: 60,
  },
  statBadgeSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  statNumber: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '700',
  },
  statNumberSuccess: {
    color: '#10b981',
  },
  statLabel: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  importHeaderButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  swipeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 6,
  },
  swipeHintText: {
    color: '#64748b',
    fontSize: 12,
  },
  listContent: {
    padding: 16,
    paddingTop: 4,
    paddingBottom: 100,
  },
  stopCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stopCardActive: {
    backgroundColor: '#334155',
    transform: [{ scale: 1.02 }],
    borderColor: '#3b82f6',
  },
  stopCardCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  dragHandle: {
    padding: 4,
    marginRight: 8,
  },
  stopNumber: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  stopNumberText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  stopInfo: {
    flex: 1,
  },
  stopNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  stopName: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  textCompleted: {
    color: '#64748b',
    textDecorationLine: 'line-through',
  },
  priorityTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  priorityTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  stopAddress: {
    color: '#94a3b8',
    fontSize: 13,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    color: '#64748b',
    fontSize: 12,
  },
  chevron: {
    marginLeft: 8,
  },
  swipeAction: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 90,
    marginBottom: 10,
    borderRadius: 16,
  },
  swipeComplete: {
    backgroundColor: '#10b981',
    marginRight: 8,
  },
  swipeDelete: {
    backgroundColor: '#ef4444',
    marginLeft: 8,
  },
  swipeButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  swipeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    color: '#f8fafc',
    fontSize: 22,
    fontWeight: '700',
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 28,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82f6',
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 14,
    gap: 10,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
  },
  importButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 14,
    gap: 10,
    marginTop: 12,
    borderWidth: 2,
    borderColor: '#3b82f6',
  },
  importButtonText: {
    color: '#3b82f6',
    fontSize: 17,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
});
