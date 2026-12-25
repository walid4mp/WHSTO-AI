'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ComponentType } from 'react';
import type { Role } from '@whsto/core';
import { ADMIN_SECTIONS, sectionsFor, type OwnScreen } from '@whsto/core/admin';
import { useProfile } from '@whsto/core/react';
import { Models } from '@/components/admin/models';
import { Overview } from '@/components/admin/overview';
import { People } from '@/components/admin/people';
import { Limits, Trail } from '@/components/admin/settings';
import { section } from '@/components/admin/view';
import { Empty, PageHeader, QueryView } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

type Body = ComponentType<{ role: Role }>;
const OWN: Record<OwnScreen, () => React.ReactNode> = { overview: Overview, people: People, models: Models, limits: Limits, trail: Trail };
const BODIES = Object.fromEntries(ADMIN_SECTIONS.flatMap(({ items }) => items.map((s): [string, Body] => [s.id, s.view ? section(s.view) : OWN[s.id]])));

/** Hides what a person cannot do. The server decides again on every request. */
export default function AdminPage() {
  const { t } = usePreferences();
  const profile = useProfile();
  const router = useRouter();
  const wanted = useSearchParams().get('tab');
  return (
    <div className="content content-wide admin">
      <PageHeader title={t('nav.admin')} />
      <QueryView query={profile}>
        {({ role }) => {
          const groups = sectionsFor(role);
          const all = groups.flatMap((g) => g.items);
          const now = all.find((x) => x.id === wanted) ?? all[0];
          if (!now) return <Empty title={t('admin.no_access')} />;
          const Body = BODIES[now.id]!;
          return (
            <div className="admin-frame">
              <nav aria-label={t('admin.sections')} className="admin-nav">
                {groups.map((g) => (
                  <div key={g.group}><h2>{t(`admin.group.${g.group}`)}</h2>
                    <ul className="nav">{g.items.map((s) => <li key={s.id}><Link href={`/admin?tab=${s.id}`} scroll={false} aria-current={s === now ? 'page' : undefined}>{t(`admin.section.${s.id}`)}</Link></li>)}</ul></div>
                ))}
              </nav>
              <select className="input admin-pick" aria-label={t('admin.sections')} value={now.id} onChange={(e) => router.replace(`/admin?tab=${e.target.value}`, { scroll: false })}>
                {groups.map((g) => <optgroup key={g.group} label={t(`admin.group.${g.group}`)}>{g.items.map((s) => <option key={s.id} value={s.id}>{t(`admin.section.${s.id}`)}</option>)}</optgroup>)}
              </select>
              <div className="admin-body"><h2 className="admin-title">{t(`admin.section.${now.id}`)}</h2><Body key={now.id} role={role} /></div>
            </div>
          );
        }}
      </QueryView>
    </div>
  );
}
