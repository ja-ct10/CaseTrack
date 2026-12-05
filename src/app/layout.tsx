import { Suspense } from "react";
import { Workspace } from "@/components/workspace";
import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./globals.css";
import { AppProvider } from "@/lib/store";
import { Toaster } from "sonner";
export const metadata: Metadata = {
  title: "CaseTrack | Case Management & Operations",
  description:
    "A connected customer advocacy and case resolution demonstration workspace.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AppProvider>
          <Suspense fallback={<div className="boot">Opening CaseTrack…</div>}>
            <Workspace />
          </Suspense>
          {children}
          <Toaster richColors position="top-right" closeButton />
        </AppProvider>
      </body>
    </html>
  );
}
