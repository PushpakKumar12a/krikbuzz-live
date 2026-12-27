import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import { StoreProvider } from "@/providers/store-provider";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Krikbuzz Live",
  description: "Your real-time cricket match centre.",
  applicationName: "Krikbuzz Live",
  appleWebApp: {
    capable: true,
    title: "Krikbuzz Live",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/favicon-circle.png", sizes: "64x64", type: "image/png" },
      { url: "/icons/favicon-circle-192.png", sizes: "192x192", type: "image/png" },
      { url: "/logo.png", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#006b48",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>
          <AppShell>{children}</AppShell>
        </StoreProvider>
      </body>
    </html>
  );
}
