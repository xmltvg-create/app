import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore } from '../../src/store/stopsStore';
import { TelemetryCard } from '../../src/components/TelemetryCard';

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const { stops, clearStops } = useStopsStore();

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await logout();
          clearStops();
          router.replace('/');
        },
      },
    ]);
  };

  const handleClearRoute = () => {
    Alert.alert(
      'Clear All Stops',
      'This will delete all your saved stops. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            // Delete all stops
            for (const stop of stops) {
              await useStopsStore.getState().deleteStop(stop.id);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container}>
      {/* Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatarContainer}>
          {user?.picture ? (
            <Image source={{ uri: user.picture }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Ionicons name="person" size={40} color="#64748b" />
            </View>
          )}
        </View>
        <Text style={styles.userName}>{user?.name || 'User'}</Text>
        <Text style={styles.userEmail}>{user?.email || ''}</Text>
      </View>

      {/* Stats */}
      <View style={styles.statsCard}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{stops.length}</Text>
          <Text style={styles.statLabel}>Total Stops</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>
            {stops.filter((s) => s.priority === 'high').length}
          </Text>
          <Text style={styles.statLabel}>High Priority</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>
            {stops.filter((s) => s.time_window?.start).length}
          </Text>
          <Text style={styles.statLabel}>With Time Window</Text>
        </View>
      </View>

      {/* Telemetry tile — rolls up the last 7 days of archived routes and
          surfaces three traffic-light metrics (arrival proximity, geofence
          hook firing, Phase 1 ML readiness). Wired here so the driver
          sees data quality at a glance without curling URLs. */}
      <TelemetryCard />

      {/* Menu Items */}
      <View style={styles.menuSection}>
        <Text style={styles.sectionTitle}>Route Management</Text>
        
        <TouchableOpacity style={styles.menuItem} onPress={handleClearRoute}>
          <View style={[styles.menuIcon, { backgroundColor: '#fef2f2' }]}>
            <Ionicons name="trash-outline" size={20} color="#ef4444" />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuText}>Clear All Stops</Text>
            <Text style={styles.menuSubtext}>Delete all saved stops</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#64748b" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push('/billing' as any)}
          testID="profile-billing-menu-item"
        >
          <View style={[styles.menuIcon, { backgroundColor: '#fef3c7' }]}>
            <Ionicons name="sparkles-outline" size={20} color="#d97706" />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuText}>RouTeD Pro</Text>
            <Text style={styles.menuSubtext}>Manage subscription or start a 7-day free trial</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#64748b" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push('/android-auto')}
          testID="profile-android-auto-menu-item"
        >
          <View style={[styles.menuIcon, { backgroundColor: '#eff6ff' }]}>
            <Ionicons name="car-sport-outline" size={20} color="#2563eb" />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuText}>Android Auto</Text>
            <Text style={styles.menuSubtext}>Open setup and in-car feature status</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#64748b" />
        </TouchableOpacity>
      </View>

      <View style={styles.menuSection}>
        <Text style={styles.sectionTitle}>About</Text>
        
        <View style={styles.menuItem}>
          <View style={[styles.menuIcon, { backgroundColor: '#eff6ff' }]}>
            <Ionicons name="information-circle-outline" size={20} color="#3b82f6" />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuText}>App Version</Text>
            <Text style={styles.menuSubtext}>1.0.0</Text>
          </View>
        </View>

        <View style={styles.menuItem}>
          <View style={[styles.menuIcon, { backgroundColor: '#f0fdf4' }]}>
            <Ionicons name="sparkles-outline" size={20} color="#10b981" />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuText}>Powered By</Text>
            <Text style={styles.menuSubtext}>AI Route Optimization</Text>
          </View>
        </View>
      </View>

      {/* Logout Button */}
      <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={20} color="#ef4444" />
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>

      <View style={styles.footer} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  profileCard: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#ffffff',
    margin: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  avatarContainer: {
    marginBottom: 16,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: '#3b82f6',
  },
  avatarPlaceholder: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userName: {
    color: '#0f172a',
    fontSize: 20,
    fontWeight: '600',
  },
  userEmail: {
    color: '#64748b',
    fontSize: 14,
    marginTop: 4,
  },
  statsCard: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    color: '#0f172a',
    fontSize: 24,
    fontWeight: 'bold',
  },
  statLabel: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 4,
  },
  statDivider: {
    width: 1,
    backgroundColor: '#e2e8f0',
  },
  menuSection: {
    marginTop: 24,
    marginHorizontal: 16,
  },
  sectionTitle: {
    color: '#64748b',
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginBottom: 12,
    marginLeft: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuContent: {
    flex: 1,
    marginLeft: 12,
  },
  menuText: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '500',
  },
  menuSubtext: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 2,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
    marginHorizontal: 16,
    marginTop: 32,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  logoutText: {
    color: '#ef4444',
    fontSize: 16,
    fontWeight: '600',
  },
  footer: {
    height: 40,
  },
});
