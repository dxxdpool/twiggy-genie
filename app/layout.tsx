import { Poppins } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// An Indian typeface that also has Devanagari letters. Next.js downloads it once, when building.
const font = Poppins({ subsets: ["latin", "devanagari"], weight: ["400", "500", "700"], variable: "--font" });

export const metadata = { title: "Twiggy Genie", description: "Order food by talking. Genie checks your diet and allergies on every dish." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
