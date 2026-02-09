import React, { useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';
import { View, StyleSheet, Platform } from 'react-native';

interface MapViewProps {
  html: string;
  style?: any;
  onMapReady?: () => void;
  onMessage?: (message: any) => void;
}

export interface MapViewRef {
  injectJS: (script: string) => void;
  updateLocation: (location: { latitude: number; longitude: number; heading?: number }) => void;
  updateLiveRoute: (geometry: any) => void;
  updateTraveledPath: (path: Array<{ lng: number; lat: number }>) => void;
  recenterCamera: (location: { latitude: number; longitude: number; heading?: number; zoom?: number }) => void;
}

export const MapViewComponent = forwardRef<MapViewRef, MapViewProps>(
  ({ html, style, onMapReady, onMessage }, ref) => {
    const webViewRef = useRef<any>(null);
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const isReadyRef = useRef(false);

    const injectJS = useCallback((script: string) => {
      if (Platform.OS === 'web') {
        try {
          iframeRef.current?.contentWindow?.postMessage({ type: 'EXEC_JS', script }, '*');
        } catch (e) {
          console.log('Iframe injection error:', e);
        }
      } else {
        webViewRef.current?.injectJavaScript(`${script}; true;`);
      }
    }, []);

    useImperativeHandle(ref, () => ({
      injectJS,
      updateLocation: (location) => {
        const script = `
          if (window.updateDriverLocation) {
            window.updateDriverLocation(${location.latitude}, ${location.longitude}, ${location.heading || 0});
          }
        `;
        injectJS(script);
      },
      updateLiveRoute: (geometry) => {
        const script = `
          if (window.updateLiveRoute) {
            window.updateLiveRoute(${JSON.stringify(geometry)});
          }
        `;
        injectJS(script);
      },
      updateTraveledPath: (path) => {
        const script = `
          if (window.updateTraveledPath) {
            window.updateTraveledPath(${JSON.stringify(path)});
          }
        `;
        injectJS(script);
      },
      recenterCamera: (location) => {
        const script = `
          if (window.smoothPanTo && window.smoothPanTo.forcePanTo) {
            window.smoothPanTo.forcePanTo(${location.longitude}, ${location.latitude}, ${location.heading || 0}, undefined, ${location.zoom || 16});
          } else if (window.map) {
            window.map.easeTo({
              center: [${location.longitude}, ${location.latitude}],
              bearing: ${location.heading || 0},
              zoom: ${location.zoom || 16},
              duration: 500
            });
          }
        `;
        injectJS(script);
      },
    }));

    // Listen for map ready message from iframe (web only)
    useEffect(() => {
      if (Platform.OS === 'web') {
        const handleMessage = (event: MessageEvent) => {
          if (event.data?.type === 'MAP_READY') {
            isReadyRef.current = true;
            onMapReady?.();
          } else if (event.data?.type && onMessage) {
            onMessage(event.data);
          }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
      }
    }, [onMapReady, onMessage]);

    if (Platform.OS === 'web') {
      return (
        <View style={[styles.container, style]}>
          <iframe
            ref={(el) => { iframeRef.current = el; }}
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

    const { WebView } = require('react-native-webview');
    
    // Injected script to ensure ReactNativeWebView is properly set up on Android
    const injectedJavaScript = `
      (function() {
        // Ensure window.ReactNativeWebView exists
        if (!window.ReactNativeWebView) {
          window.ReactNativeWebView = {
            postMessage: function(data) {
              window.postMessage(data);
            }
          };
        }
        
        // Create a safe postMessage wrapper
        window.safePostMessage = function(message) {
          try {
            var msgStr = typeof message === 'string' ? message : JSON.stringify(message);
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(msgStr);
            }
          } catch(e) {
            console.log('PostMessage error:', e);
          }
        };
        
        true;
      })();
    `;
    
    return (
      <WebView
        ref={webViewRef}
        source={{ html }}
        style={[styles.container, style]}
        // Critical touch handling props
        scrollEnabled={false}
        nestedScrollEnabled={false}
        overScrollMode="never"
        bounces={false}
        // Android-specific touch handling
        androidLayerType="hardware"
        // Required for JavaScript
        javaScriptEnabled={true}
        domStorageEnabled={true}
        // Inject JS early
        injectedJavaScript={injectedJavaScript}
        injectedJavaScriptBeforeContentLoaded={injectedJavaScript}
        // Message handling
        onMessage={(event: any) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'MAP_READY') {
              isReadyRef.current = true;
              onMapReady?.();
            } else if (data.type && onMessage) {
              onMessage(data);
            }
          } catch (e) {
            console.log('WebView message parse error:', e);
          }
        }}
        // Content settings
        originWhitelist={['*']}
        mixedContentMode="always"
        allowFileAccess={true}
        cacheEnabled={true}
        // Allow touch pass-through to content
        allowsInlineMediaPlayback={true}
      />
    );
  }
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
