import type { Metadata } from "next";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import { StoreProvider } from "@/providers/store-provider";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Krikbuzz Live",
  description: "Your real-time cricket match centre.",
  icons: { icon: "/logo.png" },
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
