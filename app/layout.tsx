import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Opportunity Radar — Live Opportunities for Indian College Students",
  description:
    "Live internships, hackathons, competitions, scholarships, fellowships, and open-source programs from 20 trusted sources, matched to your profile.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
