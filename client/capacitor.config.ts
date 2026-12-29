import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "nl.partyhub.app",
  appName: "PartyHub",
  webDir: "dist",
  android: {
    backgroundColor: "#070914",
    allowMixedContent: true
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: "DARK",
      backgroundColor: "#070914"
    }
  }
};

export default config;
