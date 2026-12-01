import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.bikesurgeon.customer",
  appName: "Bike Surgeon",
  webDir: "dist",
  backgroundColor: "#ffffff",
  server: {
    // Staff sign-in (src/staff.ts, Sam 1 Dec): the ERP opens inside the app's own screen, never in a browser
    allowNavigation: ["panel.bikesurgeon.online"],
    // the ERP not opening (no internet, server down): the app's own page with Try again (public/offline.html)
    errorPath: "offline.html",
  },
  ios: {
    contentInset: "never",
    scrollEnabled: false,
    backgroundColor: "#ffffff",
  },
  android: {
    backgroundColor: "#ffffff",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: "#ffffff",
      showSpinner: false,
    },
    Keyboard: {
      resize: "native",
    },
  },
};

export default config;
