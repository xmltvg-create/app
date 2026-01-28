import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStopsStore } from '../src/store/stopsStore';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface GeocodingResult {
  id: string;
  place_name: string;
  latitude: number;
  longitude: number;
}

export default function AddStopScreen() {
  const router = useRouter();
  const { addStop } = useStopsStore();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<GeocodingResult | null>(null);
  
  const [name, setName] = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [timeStart, setTimeStart] = useState('');
  const [timeEnd, setTimeEnd] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const searchTimeout = setTimeout(() => {
      if (searchQuery.length >= 3) {
        searchAddress();
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(searchTimeout);
  }, [searchQuery]);

  const searchAddress = async () => {
    setSearching(true);
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/geocode?query=${encodeURIComponent(searchQuery)}`
      );
      const data = await response.json();
      setSearchResults(data);
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setSearching(false);
    }
  };

  const selectLocation = (result: GeocodingResult) => {
    setSelectedLocation(result);
    setSearchQuery(result.place_name);
    setSearchResults([]);
    if (!name) {
      // Extract a short name from the address
      const shortName = result.place_name.split(',')[0];
      setName(shortName);
    }
  };

  const handleSave = async () => {
    if (!selectedLocation) return;
    
    setSaving(true);
    try {
      await addStop({
        address: selectedLocation.place_name,
        name: name || undefined,
        latitude: selectedLocation.latitude,
        longitude: selectedLocation.longitude,
        priority,
        time_window: (timeStart || timeEnd) ? {
          start: timeStart || undefined,
          end: timeEnd || undefined,
        } : undefined,
        notes: notes || undefined,
      });
      router.back();
    } catch (error) {
      console.error('Save error:', error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="close" size={28} color="#f8fafc" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Add Stop</Text>
          <TouchableOpacity
            onPress={handleSave}
            disabled={!selectedLocation || saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#3b82f6" />
            ) : (
              <Text
                style={[
                  styles.saveButton,
                  !selectedLocation && styles.saveButtonDisabled,
                ]}
              >
                Save
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
          {/* Address Search */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Location</Text>
            <View style={styles.searchContainer}>
              <Ionicons name="search" size={20} color="#64748b" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search for an address..."
                placeholderTextColor="#64748b"
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoFocus
              />
              {searching && <ActivityIndicator size="small" color="#3b82f6" />}
            </View>

            {searchResults.length > 0 && (
              <View style={styles.searchResults}>
                {searchResults.map((result) => (
                  <TouchableOpacity
                    key={result.id}
                    style={styles.searchResultItem}
                    onPress={() => selectLocation(result)}
                  >
                    <Ionicons name="location" size={20} color="#3b82f6" />
                    <Text style={styles.searchResultText} numberOfLines={2}>
                      {result.place_name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {selectedLocation && (
              <View style={styles.selectedLocation}>
                <Ionicons name="checkmark-circle" size={20} color="#10b981" />
                <Text style={styles.selectedLocationText}>
                  {selectedLocation.place_name}
                </Text>
              </View>
            )}
          </View>

          {/* Stop Name */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Name (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., John's House, Office"
              placeholderTextColor="#64748b"
              value={name}
              onChangeText={setName}
            />
          </View>

          {/* Priority */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Priority</Text>
            <View style={styles.priorityButtons}>
              {(['high', 'medium', 'low'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[
                    styles.priorityButton,
                    priority === p && styles.priorityButtonActive,
                    priority === p && p === 'high' && styles.priorityHigh,
                    priority === p && p === 'low' && styles.priorityLow,
                  ]}
                  onPress={() => setPriority(p)}
                >
                  <Ionicons
                    name={p === 'high' ? 'flag' : 'flag-outline'}
                    size={18}
                    color={priority === p ? '#fff' : '#94a3b8'}
                  />
                  <Text
                    style={[
                      styles.priorityButtonText,
                      priority === p && styles.priorityButtonTextActive,
                    ]}
                  >
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Time Window */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Time Window (Optional)</Text>
            <View style={styles.timeInputs}>
              <View style={styles.timeInputWrapper}>
                <Text style={styles.timeLabel}>From</Text>
                <TextInput
                  style={styles.timeInput}
                  placeholder="09:00"
                  placeholderTextColor="#64748b"
                  value={timeStart}
                  onChangeText={setTimeStart}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <View style={styles.timeDivider}>
                <Ionicons name="arrow-forward" size={20} color="#64748b" />
              </View>
              <View style={styles.timeInputWrapper}>
                <Text style={styles.timeLabel}>To</Text>
                <TextInput
                  style={styles.timeInput}
                  placeholder="17:00"
                  placeholderTextColor="#64748b"
                  value={timeEnd}
                  onChangeText={setTimeEnd}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
            </View>
          </View>

          {/* Notes */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Notes (Optional)</Text>
            <TextInput
              style={[styles.input, styles.notesInput]}
              placeholder="Add any delivery notes..."
              placeholderTextColor="#64748b"
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={3}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  keyboardView: {
    flex: 1,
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
  saveButton: {
    color: '#3b82f6',
    fontSize: 16,
    fontWeight: '600',
  },
  saveButtonDisabled: {
    color: '#475569',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    paddingHorizontal: 16,
    gap: 12,
  },
  searchInput: {
    flex: 1,
    color: '#f8fafc',
    fontSize: 16,
    paddingVertical: 14,
  },
  searchResults: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    marginTop: 8,
    overflow: 'hidden',
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    gap: 12,
  },
  searchResultText: {
    flex: 1,
    color: '#e2e8f0',
    fontSize: 14,
  },
  selectedLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderRadius: 12,
    padding: 16,
    marginTop: 12,
    gap: 12,
  },
  selectedLocationText: {
    flex: 1,
    color: '#10b981',
    fontSize: 14,
  },
  input: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#f8fafc',
    fontSize: 16,
  },
  notesInput: {
    height: 100,
    textAlignVertical: 'top',
  },
  priorityButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  priorityButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1e293b',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  priorityButtonActive: {
    backgroundColor: '#3b82f6',
  },
  priorityHigh: {
    backgroundColor: '#ef4444',
  },
  priorityLow: {
    backgroundColor: '#6b7280',
  },
  priorityButtonText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
  },
  priorityButtonTextActive: {
    color: '#fff',
  },
  timeInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  timeInputWrapper: {
    flex: 1,
  },
  timeLabel: {
    color: '#64748b',
    fontSize: 12,
    marginBottom: 6,
  },
  timeInput: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#f8fafc',
    fontSize: 16,
    textAlign: 'center',
  },
  timeDivider: {
    paddingTop: 20,
  },
});
