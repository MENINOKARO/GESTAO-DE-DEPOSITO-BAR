import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.gestaonegocios360.app',
  appName: 'Gestão de Negócios 360°',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  android: {
    allowMixedContent: process.env.NODE_ENV !== 'production' && process.env.CAPACITOR_ALLOW_MIXED_CONTENT === 'true'
  }
};

export default config;
