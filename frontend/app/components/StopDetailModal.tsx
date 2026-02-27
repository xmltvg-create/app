import React from 'react';
import { View, Text, TouchableOpacity, Modal, Alert, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Stop } from '../../src/store/stopsStore';
import { getSuburbColor } from '../../src/utils/route';

interface StopDetailModalProps {
  stop: Stop | null;
  stops: Stop[];
  currentLocation: { latitude: number; longitude: number; heading?: number } | null;
  onClose: () => void;
  onComplete: (id: string) => Promise<void>;
  onNavigate: (stop: Stop) => void;
}

export const StopDetailModal = ({
  stop, stops, currentLocation, onClose, onComplete, onNavigate,
}: StopDetailModalProps) => {
  return (
    <Modal visible={!!stop} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.stopModalOverlay}>
        <TouchableOpacity style={s.stopModalBackdrop} activeOpacity={1} onPress={onClose} />
        <View style={s.stopModalContent}>
          {stop && (
            <>
              <View style={s.stopModalHeader}>
                <View style={[s.stopModalBadge, { backgroundColor: getSuburbColor(stop.suburb) }]}>
                  <Text style={s.stopModalBadgeText}>
                    #{stops.findIndex(ss => ss._id === stop._id) + 1}
                  </Text>
                </View>
                <TouchableOpacity onPress={onClose} style={s.stopModalClose} data-testid="close-stop-modal">
                  <Ionicons name="close" size={24} color="#64748b" />
                </TouchableOpacity>
              </View>

              <View style={s.stopModalBody}>
                <Text style={s.stopModalAddress}>{stop.address}</Text>
                {stop.suburb && (
                  <View style={s.stopModalSuburbContainer}>
                    <Ionicons name="business" size={14} color="#8b5cf6" />
                    <Text style={s.stopModalSuburb}>{stop.suburb}</Text>
                  </View>
                )}
                <View style={s.stopModalStatus}>
                  {stop.completed ? (
                    <>
                      <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                      <Text style={[s.stopModalStatusText, { color: '#10b981' }]}>Completed</Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="time-outline" size={18} color="#f59e0b" />
                      <Text style={[s.stopModalStatusText, { color: '#f59e0b' }]}>Pending</Text>
                    </>
                  )}
                </View>
              </View>

              <View style={s.stopModalActions}>
                {!stop.completed && (
                  <TouchableOpacity
                    style={[s.stopModalBtn, s.stopModalBtnComplete]}
                    onPress={async () => {
                      await onComplete(stop._id || stop.id);
                      onClose();
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    }}
                    data-testid="stop-modal-complete-btn"
                  >
                    <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
                    <Text style={s.stopModalBtnText}>Mark Complete</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[s.stopModalBtn, s.stopModalBtnNavigate]}
                  onPress={() => {
                    if (!currentLocation) {
                      Alert.alert('Location Required', 'Please enable location services to navigate.');
                      return;
                    }
                    onClose();
                    onNavigate(stop);
                  }}
                  data-testid="stop-modal-navigate-btn"
                >
                  <Ionicons name="navigate-outline" size={20} color="#fff" />
                  <Text style={s.stopModalBtnText}>Navigate</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const s = StyleSheet.create({
  stopModalOverlay: { flex: 1, justifyContent: 'flex-end' },
  stopModalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  stopModalContent: { backgroundColor: '#1e293b', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  stopModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  stopModalBadge: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  stopModalBadgeText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  stopModalClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#334155', justifyContent: 'center', alignItems: 'center' },
  stopModalBody: { marginBottom: 16 },
  stopModalAddress: { fontSize: 16, fontWeight: '600', color: '#f1f5f9', marginBottom: 8 },
  stopModalSuburbContainer: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  stopModalSuburb: { fontSize: 13, color: '#94a3b8' },
  stopModalStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stopModalStatusText: { fontSize: 13, fontWeight: '600' },
  stopModalActions: { flexDirection: 'row', gap: 10 },
  stopModalBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 12 },
  stopModalBtnText: { fontSize: 14, fontWeight: '600', color: '#fff' },
  stopModalBtnComplete: { backgroundColor: '#10b981' },
  stopModalBtnNavigate: { backgroundColor: '#3b82f6' },
});
