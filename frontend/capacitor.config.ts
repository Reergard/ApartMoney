/// <reference types="@capacitor-community/sqlite" />
/// <reference types="@capgo/capacitor-share-target" />
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.apartmoney',
  appName: 'ApartMoney',
  webDir: 'dist',
  plugins: {
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosIsEncryption: true,
      iosKeychainPrefix: 'apartmoney',
      androidIsEncryption: true,
    },
    CapacitorShareTarget: {
      // Только Android. Для iOS нужен App Group и share extension — отдельный спайк.
      cleanupSharedFiles: true,
    },
  },
};

export default config;
