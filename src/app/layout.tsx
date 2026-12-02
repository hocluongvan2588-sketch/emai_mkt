import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Vexim Mail Engine — Hệ thống Email Marketing & B2B Outreach',
  description:
    'Nền tảng gửi email B2B tự động, xoay vòng hộp thư vệ tinh và Master Inbox tập trung cho Vexim.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
