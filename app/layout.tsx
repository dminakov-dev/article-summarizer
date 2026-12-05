import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Article Summarizer",
  description: "Paste an article URL and get a short summary.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
