import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Entrar · QuieroComer",
  description: "Entra a tu restaurante en QuieroComer.",
  robots: { index: false, follow: false },
};

export default function EntrarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
