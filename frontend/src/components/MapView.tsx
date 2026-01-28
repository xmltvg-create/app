import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';

interface MapViewProps {
  html: string;
  style?: any;
}

export function MapViewComponent({ html, style }: MapViewProps) {
  if (Platform.OS === 'web') {
    // For web, use an iframe with srcdoc
    return (
      <View style={[styles.container, style]}>
        <iframe
          srcDoc={html}
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
          }}
          title="Map"
        />
      </View>
    );
  }

  // For native platforms, use WebView
  const { WebView } = require('react-native-webview');
  return (
    <WebView
      source={{ html }}
      style={[styles.container, style]}
      scrollEnabled={false}
      javaScriptEnabled={true}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
