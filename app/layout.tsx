import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MINDSTROKE — Think Alike. Draw Alike.",
  description: "Two minds. Two canvases. One word. A multiplayer drawing game for 4, 6 or 8 players.",
  icons: { icon: "/mindstroke.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
