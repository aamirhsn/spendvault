import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.fiscus.wallet',
  appName: 'Fiscus',
  webDir: 'dist',
  android: {
    // All data stays on the device; the WebView never needs cleartext HTTP.
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_fiscus',
      iconColor: '#10a36b',
    },
  },
};

export default config;
