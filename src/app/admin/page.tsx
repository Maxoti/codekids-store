import type { Metadata } from 'next';
import AdminApp from './adminApp';


export const metadata: Metadata = {
  title: 'Admin | CodeKids Hub',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminApp />;
}