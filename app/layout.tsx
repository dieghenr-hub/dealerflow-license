import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DealerFlow License API",
  description: "Validacao online de licencas para MetaTrader 5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}