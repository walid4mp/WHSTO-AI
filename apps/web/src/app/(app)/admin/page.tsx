'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { may, type MessageKey, type Permission } from '@whsto/core';
import { useProfile } from '@whsto/core/react';
import { Models } from '@/components/admin/models';
import { Overview } from '@/components/admin/overview';
import { People } from '@/components/admin/people';
import { Limits, Trail } from '@/components/admin/settings';
import { Empty, PageHeader, QueryView, Segmented } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

const TABS: { value: string; label: MessageKey; needs: Permission; body: () => React.ReactNode }[] = [
  { value: 'overview', label: 'admin.overview', needs: 'overview', body: Overview },
  { value: 'people', label: 'admin.users', needs: 'users', body: People },
  { value: 'models', label: 'admin.models', needs: 'models', body: Models },
  { value: 'limits', label: 'admin.settings', needs: 'limits', body: Limits },
  { value: 'trail', label: 'admin.audit', needs: 'audit', body: Trail },
];

/** Hides what a person cannot do. The server decides again on every request. */
export default function AdminPage() {
  const { t } = usePreferences();
  const profile = useProfile();
  const router = useRouter();
  const wanted = useSearchParams().get('tab');
  return (
    <div className="content content-wide">
      <PageHeader title={t('nav.admin')} />
      <QueryView query={profile}>
        {({ role }) => {
          const tabs = TABS.filter((x) => may(role, x.needs));
          const tab = tabs.find((x) => x.value === wanted) ?? tabs[0];
          if (!tab) return <Empty title={t('admin.no_access')} />;
          return (
            <>
              <Segmented label={t('nav.admin')} value={tab.value} options={tabs.map((x) => ({ value: x.value, label: t(x.label) }))} onChange={(value) => router.replace(`/admin?tab=${value}`, { scroll: false })} />
              <tab.body />
            </>
          );
        }}
      </QueryView>
    </div>
  );
}
