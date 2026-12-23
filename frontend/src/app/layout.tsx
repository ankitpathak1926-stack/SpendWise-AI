import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SpendWise — Smart Personal & Flatmate Expense Tracker",
  description:
    "Track personal money, split flatmate expenses with debt simplification, pay via UPI, and get AI savings insights + Hinglish voice logging.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased min-h-screen">{children}</body>
    </html>
  );
}
