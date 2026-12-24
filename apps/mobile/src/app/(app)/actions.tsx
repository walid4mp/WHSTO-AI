import { useState } from 'react';
import { useActions } from '@whsto/core/react';
import { ActionCard } from '@/components/action-card';
import { Btn, Choice, Empty, ErrorState, Screen, Skeleton } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function Actions() {
  const { t } = useUi();
  const [view, setView] = useState<'pending' | 'decided'>('pending');
  const actions = useActions(view);
  return (
    <Screen back title={t('actions.title')} body={t('actions.body')}>
      <Choice value={view} onChange={setView} options={[{ value: 'pending', label: t('actions.pending') }, { value: 'decided', label: t('actions.history') }]} />
      {actions.isPending ? <Skeleton /> : actions.error && !actions.items.length ? <ErrorState error={actions.error} retry={() => void actions.refetch()} />
        : actions.items.length ? actions.items.map((a) => <ActionCard key={a.id} action={a} history />)
          : view === 'pending' ? <Empty title={t('actions.empty_title')} body={t('actions.empty_body')} /> : <Empty title={t('actions.history_empty')} />}
      {actions.hasNextPage ? <Btn title={t('common.load_more')} busy={actions.isFetchingNextPage} onPress={() => void actions.fetchNextPage()} /> : null}
    </Screen>
  );
}
