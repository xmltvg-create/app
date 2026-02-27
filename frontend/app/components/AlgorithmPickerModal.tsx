import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, Modal, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

interface Algorithm {
  id: string;
  name: string;
  desc: string;
}

interface AlgorithmPickerModalProps {
  visible: boolean;
  algorithms: Algorithm[];
  selectedAlgorithm: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onOptimize: () => void;
}

export const AlgorithmPickerModal = ({
  visible, algorithms, selectedAlgorithm, onClose, onSelect, onOptimize,
}: AlgorithmPickerModalProps) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={s.modalOverlay} activeOpacity={1} onPress={onClose}>
        <View style={s.algorithmModal}>
          <View style={s.algorithmModalHeader}>
            <Text style={s.algorithmModalTitle}>Select Algorithm</Text>
            <TouchableOpacity onPress={onClose} data-testid="close-algorithm-modal">
              <Ionicons name="close" size={24} color="#94a3b8" />
            </TouchableOpacity>
          </View>
          <Text style={s.algorithmModalSubtitle}>Choose optimization strategy for your route</Text>
          <ScrollView style={s.algorithmList}>
            {algorithms.map((algo) => (
              <TouchableOpacity
                key={algo.id}
                style={[s.algorithmOption, selectedAlgorithm === algo.id && s.algorithmOptionSelected]}
                onPress={() => {
                  onSelect(algo.id);
                  onClose();
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }}
                data-testid={`algorithm-option-${algo.id}`}
              >
                <View style={s.algorithmOptionContent}>
                  <Text style={[s.algorithmOptionName, selectedAlgorithm === algo.id && s.algorithmOptionNameSelected]}>{algo.name}</Text>
                  <Text style={s.algorithmOptionDesc}>{algo.desc}</Text>
                </View>
                {selectedAlgorithm === algo.id && <Ionicons name="checkmark-circle" size={24} color="#3b82f6" />}
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity
            style={s.algorithmApplyBtn}
            onPress={() => { onClose(); onOptimize(); }}
            data-testid="apply-algorithm-btn"
          >
            <Ionicons name="sparkles" size={20} color="#fff" />
            <Text style={s.algorithmApplyText}>
              Optimize with {algorithms.find(a => a.id === selectedAlgorithm)?.name.split(' ').slice(1).join(' ')}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

const s = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  algorithmModal: { backgroundColor: '#1e293b', borderRadius: 20, padding: 20, width: '100%', maxWidth: 340, maxHeight: '70%' },
  algorithmModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  algorithmModalTitle: { fontSize: 18, fontWeight: '700', color: '#f8fafc' },
  algorithmModalSubtitle: { fontSize: 13, color: '#94a3b8', marginBottom: 16 },
  algorithmList: { maxHeight: 280 },
  algorithmOption: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, marginBottom: 8, backgroundColor: '#0f172a', borderWidth: 1, borderColor: 'transparent' },
  algorithmOptionSelected: { borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.1)' },
  algorithmOptionContent: { flex: 1 },
  algorithmOptionName: { fontSize: 15, fontWeight: '600', color: '#e2e8f0' },
  algorithmOptionNameSelected: { color: '#3b82f6' },
  algorithmOptionDesc: { fontSize: 12, color: '#64748b', marginTop: 2 },
  algorithmApplyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#3b82f6', borderRadius: 12, paddingVertical: 14, marginTop: 12 },
  algorithmApplyText: { fontSize: 15, fontWeight: '600', color: '#fff' },
});
