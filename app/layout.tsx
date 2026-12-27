import { Baloo_2, Mukta } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// Two Indian typefaces that also have Devanagari letters. Next.js downloads them once, when building.
const display = Baloo_2({ subsets: ["latin", "devanagari"], weight: "700", variable: "--font-display" });
const body = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "500", "700"], variable: "--font-body" });

export const metadata = { title: "Twiggy Genie", description: "Order food by talking. Genie checks your diet and allergies on every dish." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
