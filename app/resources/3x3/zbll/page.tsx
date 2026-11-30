import type { Metadata } from 'next';
import ZBLLClient1 from './ZBLLClient1';

export const metadata: Metadata = {
  title: '3×3 ZBLL Algorithms',
  alternates: { canonical: '/resources/3x3/zbll' },
  description: 'Complete 3x3 ZBLL algorithm database. Covers T, U, L, H, and Pi sets with visual diagrams.',
};

export default function ZBLLPage() {
  return <ZBLLClient1 />;
}
