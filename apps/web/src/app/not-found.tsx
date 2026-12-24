import Link from 'next/link';
import { Mark } from '@/components/brand';
import { NotFoundText } from '@/components/not-found-text';

export default function NotFound() {
  return <main className="center-page"><Mark size={56} /><NotFoundText /><Link className="button button-primary" href="/home">WHSTO AI</Link></main>;
}
