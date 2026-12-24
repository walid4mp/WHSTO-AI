'use client';
import { useState } from 'react';
import { useActions } from '@whsto/core/react';
import { ActionCard } from '@/components/action-card';
import { Button, Empty, ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export default function ActionsPage() {
  const { t } = usePreferences();
  const [view, setView] = useState<'pending' | 'decided'>('pending');
  const actions = useActions(view);
  return (
    <div className="content">
      <PageHeader title={t('actions.title')} body={t('actions.body')} />
      <div><Segmented label={t('actions.title')} value={view} onChange={setView} options={[
        { value: 'pending', label: t('actions.pending') }, { value: 'decided', label: t('actions.history') },
      ]} /></div>
      {actions.isPending ? <Skeleton /> : actions.error ? <ErrorState error={actions.error} retry={() => void actions.refetch()} />
        : actions.items.length ? actions.items.map((a) => <ActionCard key={a.id} action={a} history />)
          : view === 'pending' ? <Empty title={t('actions.empty_title')} body={t('actions.empty_body')} /> : <Empty title={t('actions.history_empty')} />}
      {actions.hasNextPage ? <Button busy={actions.isFetchingNextPage} onClick={() => void actions.fetchNextPage()}>{t('common.load_more')}</Button> : null}
    </div>
  );
}
