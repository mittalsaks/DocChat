import "./globals.css";
export const metadata = { title: "DocChat: ask your documents", description: "Ask questions about your own documents. Every answer is cited and verified." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" style={{ colorScheme: "dark" }}><body className="bg-bg text-fg antialiased">{children}</body></html>;
}
