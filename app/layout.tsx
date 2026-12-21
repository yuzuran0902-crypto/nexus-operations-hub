import type { Metadata } from "next";
import { DeploymentRecovery } from "@/components/deployment-recovery";
import "./globals.css";
import "./overrides.css";
import "./save-feedback.css";

export const metadata: Metadata = {
  title: "NEXUS Operations Hub",
  description: "メンバーと1on1を継続的に支える、NEXUS運営専用システム。",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon-32.png",
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="antialiased"><DeploymentRecovery/>{children}</body>
    </html>
  );
}
