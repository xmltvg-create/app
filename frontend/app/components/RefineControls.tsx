import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface DrawnSection {
  id: number;
  color: string;
  stopIds: string[];
  polygon: { lat: number; lng: number }[];
}

interface RefineControlsProps {
  insets: { bottom: number };
  isActivelyDrawing: boolean;
  drawnSections: DrawnSection[];
  optimizing: boolean;
  stopFreehandDrawing: () => void;
  startFreehandDrawing: () => void;
  undoLastSection: () => void;
  applySections: () => void;
  exitRefineMode: () => void;
}

export const RefineControls = ({
  insets, isActivelyDrawing, drawnSections, optimizing,
  stopFreehandDrawing, startFreehandDrawing, undoLastSection, applySections, exitRefineMode,
}: RefineControlsProps) => {
  return (
    <View style={[s.floatingRefinePanel, { bottom: insets.bottom + 16 }]} data-testid="refine-mode-controls">
      {isActivelyDrawing ? (
        <View style={s.drawingStatusBar} data-testid="drawing-status-bar">
          <View style={s.drawingPulse} />
          <Text style={s.drawingStatusText}>Draw around stops to group them</Text>
          <TouchableOpacity style={s.cancelDrawingBtn} onPress={stopFreehandDrawing} data-testid="cancel-drawing-btn">
            <Ionicons name="close-circle" size={24} color="#ef4444" />
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {drawnSections.length > 0 && (
            <View style={s.sectionSummary} data-testid="section-summary">
              {drawnSections.map((section) => (
                <View key={section.id} style={[s.sectionPill, { backgroundColor: section.color + '40' }]}>
                  <View style={[s.sectionPillDot, { backgroundColor: section.color }]} />
                  <Text style={[s.sectionPillText, { color: section.color }]}>
                    Group {section.id}: {section.stopIds.length} stops
                  </Text>
                </View>
              ))}
            </View>
          )}
          
          <View style={s.refineActionRow}>
            <TouchableOpacity 
              style={[s.refineActionBtn, drawnSections.length === 0 && s.refineActionBtnDisabled]}
              onPress={undoLastSection} disabled={drawnSections.length === 0} data-testid="undo-section-btn"
            >
              <Ionicons name="arrow-undo" size={20} color={drawnSections.length > 0 ? "#fff" : "#94a3b8"} />
              <Text style={[s.refineActionBtnText, drawnSections.length === 0 && s.refineActionBtnTextDisabled]}>Undo</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={s.drawNextGroupBtn} onPress={startFreehandDrawing} data-testid="draw-next-group-btn">
              <Ionicons name="brush" size={20} color="#fff" />
              <Text style={s.drawNextGroupBtnText}>Draw group</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[s.reoptimizeBtn, drawnSections.length === 0 && s.reoptimizeBtnDisabled]}
              onPress={applySections} disabled={drawnSections.length === 0 || optimizing} data-testid="reoptimize-route-btn"
            >
              {optimizing ? <ActivityIndicator size="small" color="white" /> : (
                <>
                  <Ionicons name="refresh" size={18} color="white" />
                  <Text style={s.reoptimizeBtnText}>Reoptimize</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
          
          <TouchableOpacity style={s.exitRefineBtn} onPress={exitRefineMode} data-testid="exit-refine-mode-btn">
            <Ionicons name="close" size={16} color="rgba(255,255,255,0.7)" />
            <Text style={s.exitRefineBtnText}>Exit drawing mode</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  floatingRefinePanel: { position: 'absolute', left: 12, right: 12, backgroundColor: 'rgba(15,23,42,0.95)', borderRadius: 16, padding: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 12 },
  drawingStatusBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  drawingPulse: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#ef4444' },
  drawingStatusText: { flex: 1, fontSize: 14, color: '#fff', fontWeight: '500' },
  cancelDrawingBtn: { padding: 4 },
  sectionSummary: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  sectionPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8 },
  sectionPillDot: { width: 8, height: 8, borderRadius: 4 },
  sectionPillText: { fontSize: 12, fontWeight: '600' },
  refineActionRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  refineActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)' },
  refineActionBtnDisabled: { opacity: 0.4 },
  refineActionBtnText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  refineActionBtnTextDisabled: { color: '#94a3b8' },
  drawNextGroupBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, backgroundColor: '#3b82f6' },
  drawNextGroupBtnText: { fontSize: 14, fontWeight: '600', color: '#fff' },
  reoptimizeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#10b981' },
  reoptimizeBtnDisabled: { opacity: 0.4 },
  reoptimizeBtnText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  exitRefineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 6 },
  exitRefineBtnText: { fontSize: 12, color: 'rgba(255,255,255,0.6)' },
});
