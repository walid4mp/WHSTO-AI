import { useState } from 'react';
import { View } from 'react-native';
import { groupTasks, type TaskGroup } from '@whsto/core';
import { useTasks } from '@whsto/core/react';
import { Plus } from '@/components/icons';
import { TaskList, TaskSheet } from '@/components/tasks';
import { Choice, Empty, IconBtn, QueryView, Screen, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

type View_ = 'day' | 'week' | 'all';
const GROUPS: Record<View_, TaskGroup[]> = { day: ['overdue', 'today'], week: ['overdue', 'today', 'week'], all: ['overdue', 'today', 'week', 'later', 'none', 'done'] };
export default function Tasks() {
  const { t } = useUi();
  const tasks = useTasks();
  const [view, setView] = useState<View_>('all');
  const [adding, setAdding] = useState(false);
  return (
    <Screen title={t('nav.tasks')} actions={<IconBtn solid label={t('tasks.add')} icon={Plus} onPress={() => setAdding(true)} />}>
      <Choice value={view} onChange={setView} options={[{ value: 'day', label: t('tasks.view_day') }, { value: 'week', label: t('tasks.view_week') }, { value: 'all', label: t('tasks.view_all') }]} />
      <QueryView query={tasks} rows={6}>
        {(list) => {
          const groups = groupTasks(list);
          const shown = GROUPS[view].filter((g) => groups[g].length);
          if (!shown.length) return <Empty title={t('tasks.empty_title')} body={t('tasks.empty_body')} />;
          return shown.map((g) => <View key={g}><Txt v="lead" w={600} accessibilityRole="header">{t(`group.${g}`)}</Txt><TaskList tasks={groups[g]} /></View>);
        }}
      </QueryView>
      {adding ? <TaskSheet task={null} onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}
