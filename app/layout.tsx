import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Blockout → World",
  description: "Stream a Three.js blockout into EdenLive on Reactor and watch it become a world, live.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
