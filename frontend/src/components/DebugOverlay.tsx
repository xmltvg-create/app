/**
 * DebugOverlay — on-screen log banner for mobile devices without DevTools access.
 *
 * Why: Android RN drops Alert.alert() calls fired in the same JS tick (only the
 * first displays). For diagnostic purposes we need a deterministic, always-on
 * surface that records every event regardless of timing. This overlay lives at
 * the top of the screen, scrolls a ring buffer of the last 12 events, and is
 * controlled by a tiny global pub/sub so any module can append to it without
 * importing React.
 *
 * Usage:
 *   import { dbg } from '../components/DebugOverlay';
 *   dbg('TAP', 'pressed delivered');
 *
 * Mount once near the root: <DebugOverlay />.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';

type LogEvent = { id: number; ts: number; tag: string; msg: string };

const MAX = 12;
let _id = 0;
const _subs: ((events: LogEvent[]) => void)[] = [];
let _events: LogEvent[] = [];

export function dbg(tag: string, msg: string | object) {
  const ev: LogEvent = {
    id: ++_id,
    ts: Date.now(),
    tag,
    msg: typeof msg === 'string' ? msg : JSON.stringify(msg),
  };
  _events = [ev, ..._events].slice(0, MAX);
  console.log(`[dbg:${tag}]`, ev.msg);
  for (const s of _subs) s(_events);
}

export function dbgClear() {
  _events = [];
  for (const s of _subs) s(_events);
}

export const DebugOverlay: React.FC<{ enabled?: boolean }> = ({ enabled = true }) => {
  const [events, setEvents] = useState<LogEvent[]>(_events);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    _subs.push(setEvents);
    return () => {
      const i = _subs.indexOf(setEvents);
      if (i >= 0) _subs.splice(i, 1);
    };
  }, [enabled]);

  if (!enabled || events.length === 0) return null;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Pressable style={styles.bar} onPress={() => setCollapsed((c) => !c)}>
        <Text style={styles.barText}>
          {collapsed ? `▼ ${events.length} debug events (tap to expand)` : `▲ debug ${events.length} (tap to collapse · long-press to clear)`}
        </Text>
      </Pressable>
      {!collapsed && (
        <Pressable
          onLongPress={dbgClear}
          style={styles.body}
          pointerEvents="auto"
        >
          {events.map((e) => (
            <Text key={e.id} style={styles.line} numberOfLines={2}>
              <Text style={styles.tag}>{e.tag}</Text>{' '}
              <Text style={styles.ts}>{new Date(e.ts).toISOString().slice(14, 23)}</Text>{' '}
              {e.msg}
            </Text>
          ))}
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 99999,
    elevation: 50,
  },
  bar: {
    backgroundColor: 'rgba(220, 38, 38, 0.92)',
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  barText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  body: {
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 6,
    maxHeight: 240,
  },
  line: {
    color: '#a7f3d0',
    fontSize: 10,
    fontFamily: 'monospace',
    marginBottom: 2,
  },
  tag: { color: '#fbbf24', fontWeight: '700' },
  ts: { color: '#94a3b8' },
});
