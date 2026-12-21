import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'attendEase — College Attendance & Lab Tracker',
  description: 'Track college lectures, labs, weekly timetable, and 75% attendance targets.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
