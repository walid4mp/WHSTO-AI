import { useState } from 'react';
import { may, type MessageKey, type Permission } from '@whsto/core';
import { useProfile } from '@whsto/core/react';
import { Limits, Models, Overview, People, Trail } from '@/components/admin';
import { Choice, Empty, QueryView, Screen } from '@/components/ui';
import { useUi } from '@/lib/preferences';

const TABS: { value: string; label: MessageKey; needs: Permission; Body: () => React.ReactNode }[] = [
  { value: 'overview', label: 'admin.overview', needs: 'overview', Body: Overview },
  { value: 'people', label: 'admin.users', needs: 'users', Body: People },
  { value: 'models', label: 'admin.models', needs: 'models', Body: Models },
  { value: 'limits', label: 'admin.settings', needs: 'limits', Body: Limits },
  { value: 'trail', label: 'admin.audit', needs: 'audit', Body: Trail },
];

/** Hides what a person cannot do. The server decides again on every request. */
export default function Admin() {
  const { t } = useUi();
  const [wanted, setWanted] = useState('overview');
  return (
    <Screen back title={t('nav.admin')}>
      <QueryView query={useProfile()}>
        {({ role }) => {
          const tabs = TABS.filter((x) => may(role, x.needs));
          const tab = tabs.find((x) => x.value === wanted) ?? tabs[0];
          if (!tab) return <Empty title={t('admin.no_access')} />;
          return <><Choice value={tab.value} onChange={setWanted} options={tabs.map((x) => ({ value: x.value, label: t(x.label) }))} /><tab.Body /></>;
        }}
      </QueryView>
    </Screen>
  );
}
