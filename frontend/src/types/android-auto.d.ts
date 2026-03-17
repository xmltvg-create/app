declare module 'react-native-android-auto/src/index' {
  export const Screen: any;
  export const ScreenManager: any;
  export const useCarNavigation: () => {
    push: (screenName: string, params?: Record<string, any>) => void;
    pop: () => void;
  };
  export const render: (node: any) => void;
}

declare module 'react-native-android-auto/src/AndroidAutoReconciler' {
  export const render: (node: any) => void;
}

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'pane-template': any;
      'list-template': any;
      'place-list-map-template': any;
      'item-list': any;
      row: any;
      action: any;
    }
  }
}

export {};
