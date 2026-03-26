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

const MapViewInner = forwardRef<MapViewRef, MapViewProps>(
  ({ html, style, onMapReady, onMessage }, ref) => {
    const webViewRef = useRef<any>(null);
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const isReadyRef = useRef(false);
    const lastHtmlRef = useRef('');

    // Reset ready state when HTML changes — new map instance needs new MAP_READY signal
    useEffect(() => {
      isReadyRef.current = false;
    }, [html]);

    const injectJS = useCallback((script: string) => {
      if (Platform.OS === 'web') {
        try {
          iframeRef.current?.contentWindow?.postMessage({ type: 'EXEC_JS', script }, '*');
        } catch (e) {
          // silent
        }
      } else {
        webViewRef.current?.injectJavaScript(`${script}; true;`);
      }
    }, []);

    useImperativeHandle(ref, () => ({
      injectJS,
      updateLocation: (location) => {
        injectJS(`
          if (window.updateDriverLocation) {
            window.updateDriverLocation(${location.latitude}, ${location.longitude}, ${location.heading || 0});
          }
        `);
      },
      updateLiveRoute: (geometry) => {
        injectJS(`
          if (window.updateLiveRoute) {
            window.updateLiveRoute(${JSON.stringify(geometry)});
          }
        `);
      },
      updateTraveledPath: (path) => {
        injectJS(`
          if (window.updateTraveledPath) {
            window.updateTraveledPath(${JSON.stringify(path)});
          }
        `);
      },
      recenterCamera: (location) => {
        injectJS(`
          if (window.exitOverviewMode) {
            window.exitOverviewMode();
          }
          if (window.forcePanTo) {
            window.forcePanTo(${location.longitude}, ${location.latitude}, ${location.heading || 0});
          } else if (window.map) {
            window.map.easeTo({
              center: [${location.longitude}, ${location.latitude}],
              bearing: ${location.heading || 0},
              zoom: ${location.zoom || 16},
              duration: 500
            });
          }
        `);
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

    // Web: update iframe srcDoc only when html actually changes (prevents remount)
    useEffect(() => {
      if (Platform.OS === 'web' && iframeRef.current && html !== lastHtmlRef.current) {
        lastHtmlRef.current = html;
        iframeRef.current.srcdoc = html;
      }
    }, [html]);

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
              willChange: 'transform',
              transform: 'translateZ(0)',
            }}
            title="Map"
          />
        </View>
      );
    }

    const { WebView } = require('react-native-webview');
    
    const injectedJavaScript = `
      (function() {
        if (!window.ReactNativeWebView) {
          window.ReactNativeWebView = {
            postMessage: function(data) {
              window.postMessage(data);
            }
          };
        }
        window.safePostMessage = function(message) {
          try {
            var msgStr = typeof message === 'string' ? message : JSON.stringify(message);
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(msgStr);
            }
          } catch(e) {}
        };
        true;
      })();
    `;
    
    return (
      <WebView
        ref={webViewRef}
        source={{ html }}
        style={[styles.container, style]}
        scrollEnabled={false}
        nestedScrollEnabled={false}
        overScrollMode="never"
        bounces={false}
        androidLayerType="hardware"
        javaScriptEnabled={true}
        domStorageEnabled={true}
        injectedJavaScript={injectedJavaScript}
        injectedJavaScriptBeforeContentLoaded={injectedJavaScript}
        onMessage={(event: any) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'MAP_READY') {
              isReadyRef.current = true;
              onMapReady?.();
            } else if (data.type && onMessage) {
              onMessage(data);
            }
          } catch (e) {}
        }}
        originWhitelist={['*']}
        mixedContentMode="always"
        allowFileAccess={true}
        cacheEnabled={true}
        allowsInlineMediaPlayback={true}
      />
    );
  }
);

// Wrap in React.memo — only re-render when html content or callbacks actually change
export const MapViewComponent = React.memo(MapViewInner, (prev, next) => {
  // Only re-render if html changed (skip callback identity changes)
  return prev.html === next.html;
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
