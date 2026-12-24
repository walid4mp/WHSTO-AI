'use client';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { groupTasks, type TaskGroup } from '@whsto/core';
import { useTasks } from '@whsto/core/react';
import { TaskDialog, TaskList } from '@/components/tasks';
import { Button, Empty, PageHeader, QueryView, Segmented } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

type View = 'day' | 'week' | 'all';
const GROUPS: Record<View, TaskGroup[]> = {
  day: ['overdue', 'today'],
  week: ['overdue', 'today', 'week'],
  all: ['overdue', 'today', 'week', 'later', 'none', 'done'],
};
export default function TasksPage() {
  const { t } = usePreferences();
  const tasks = useTasks();
  const [view, setView] = useState<View>('all');
  const [adding, setAdding] = useState(false);
  return (
    <div className="content">
      <PageHeader title={t('nav.tasks')}><Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>{t('tasks.add')}</Button></PageHeader>
      <div><Segmented label={t('nav.tasks')} value={view} onChange={setView} options={[
        { value: 'day', label: t('tasks.view_day') }, { value: 'week', label: t('tasks.view_week') }, { value: 'all', label: t('tasks.view_all') },
      ]} /></div>
      <QueryView query={tasks} rows={6}>
        {(list) => {
          const groups = groupTasks(list);
          const shown = GROUPS[view].filter((g) => groups[g].length);
          if (!shown.length) return <Empty title={t('tasks.empty_title')} body={t('tasks.empty_body')} />;
          return shown.map((g) => <section key={g}><h2>{t(`group.${g}`)}</h2><TaskList tasks={groups[g]} /></section>);
        }}
      </QueryView>
      {adding ? <TaskDialog task={null} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
