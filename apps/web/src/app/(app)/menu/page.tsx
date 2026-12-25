'use client';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { may } from '@whsto/core';
import { useProfile } from '@whsto/core/react';
import { ADMIN, MORE, NAV, PendingCount, useOpenPages } from '@/components/shell';
import { PageHeader } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

/** Everything that doesn't fit in the phone tab bar. */
export default function MenuPage() {
  const { t } = usePreferences();
  const role = useProfile().data?.role;
  const nav = useOpenPages(NAV);
  const items = [...nav.filter((x) => !['/home', '/voice', '/tasks'].includes(x.href)), ...MORE, ...(may(role, 'overview') ? [ADMIN] : [])];
  return (
    <div className="content">
      <PageHeader title={t('nav.menu')} />
      <ul className="list">
        {items.map((x) => (
          <li key={x.href}>
            <Link href={x.href} className="plain grow row" style={{ minBlockSize: 32 }}>
              <x.icon size={21} aria-hidden="true" /><span className="grow">{t(x.label)}</span>
              {x.href === '/actions' ? <PendingCount /> : null}
              <ChevronRight size={18} className="muted flip" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
