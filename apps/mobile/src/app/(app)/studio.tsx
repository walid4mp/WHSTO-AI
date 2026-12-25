import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { formatMoment, LENGTHS, LOCALES, localeNames, STUDIO_TEXT_TOOLS, STUDIO_TOOLS, TONES, type Doc, type Locale, type StudioTool } from '@whsto/core';
import { useDocuments, useRemove, useSaveDocument, useTextStream } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { Briefcase, Copy, FileText, Languages, Lightbulb, Mail, Megaphone, Newspaper, NotebookPen, PenLine, Save, ShoppingBag, Sparkles, SpellCheck, Target, Trash2 } from '@/components/icons';
import { Markdown } from '@/components/markdown';
import { Btn, Choice, Confirm, ErrorState, Forward, Input, Item, QueryView, Row, Screen, Surface, Txt, useCopy, useToast, type Icon } from '@/components/ui';
import { gated } from '@/components/platform';
import { useUi } from '@/lib/preferences';

const ICONS: Record<StudioTool, Icon> = {
  article: Newspaper, email: Mail, post: Megaphone, product: ShoppingBag, summary: NotebookPen, rewrite: PenLine,
  proofread: SpellCheck, translate: Languages, report: Briefcase, plan: Target, ideas: Lightbulb, creative: Sparkles,
};
const isTool = (value: string | undefined): value is StudioTool => STUDIO_TOOLS.includes(value as StudioTool);

function Studio() {
  const { t } = useUi();
  const { tool, doc: id } = useLocalSearchParams<{ tool?: string; doc?: string }>();
  const documents = useDocuments();
  if (isTool(tool)) return <Tool key={tool} tool={tool} />;
  if (id) {
    const doc = documents.data?.find((d) => d.id === id);
    return doc ? <Editor key={id} doc={doc} /> : <Screen back title={t('studio.title')}><QueryView query={documents}>{() => <ErrorState error={{ code: 'not_found' }} />}</QueryView></Screen>;
  }
  return <Overview />;
}
function Overview() {
  const { p, t, locale, join } = useUi();
  const documents = useDocuments();
  return (
    <Screen back title={t('studio.title')} body={t('studio.body')}>
      <View>{STUDIO_TOOLS.map((x, i) => {
        const Icon = ICONS[x];
        return <Item key={x} last={i === STUDIO_TOOLS.length - 1} label={t(`tool.${x}`)} onPress={() => router.push(`/studio?tool=${x}`)}><Icon size={22} color={p.violet} /><View style={{ flex: 1 }}><Txt w={500}>{t(`tool.${x}`)}</Txt><Txt v="caption" c="muted">{t(`tool.${x}_hint`)}</Txt></View><Forward /></Item>;
      })}</View>
      <View>
        <Txt v="lead" w={600} accessibilityRole="header">{t('studio.saved')}</Txt>
        <QueryView query={documents} rows={3}>
          {(list) => list.length ? list.map((d, i) => (
            <Item key={d.id} last={i === list.length - 1} onPress={() => router.push(`/studio?doc=${d.id}`)}>
              <FileText size={20} color={p.muted} />
              <View style={{ flex: 1 }}><Txt numberOfLines={1}>{d.title || d.content.slice(0, 80)}</Txt><Txt v="caption" c="muted">{join(isTool(d.tool) ? t(`tool.${d.tool}`) : t('tool.draft'), formatMoment(d.updated_at, locale))}</Txt></View><Forward />
            </Item>
          )) : <Txt c="muted">{t('studio.saved_empty')}</Txt>}
        </QueryView>
      </View>
    </Screen>
  );
}
function Result({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const { t } = useUi();
  const [view, setView] = useState<'preview' | 'edit'>('preview');
  return (
    <>
      <Choice value={view} onChange={setView} options={[{ value: 'preview', label: t('studio.preview') }, { value: 'edit', label: t('studio.edit') }]} />
      {view === 'edit' ? <Input multiline accessibilityLabel={t('studio.result')} value={text} onChangeText={onChange} style={{ minHeight: 260 }} /> : <Markdown text={text} />}
    </>
  );
}
const firstLine = (text: string) => (text.split('\n').find((l) => l.trim()) ?? '').replace(/[#*_`]+/g, '').trim().slice(0, 120);

function Tool({ tool }: { tool: StudioTool }) {
  const { t, locale } = useUi();
  const toast = useToast();
  const copy = useCopy();
  const save = useSaveDocument();
  const result = useTextStream('/v1/studio');
  const onText = STUDIO_TEXT_TOOLS.includes(tool);
  const [form, setForm] = useState({ input: '', audience: '', tone: 'neutral' as (typeof TONES)[number], length: 'medium' as (typeof LENGTHS)[number], language: locale as Locale });
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const run = () => void result.start({ ...form, tool, input: form.input.trim() });
  const styled = tool !== 'proofread' && tool !== 'translate';
  return (
    <Screen back title={t(`tool.${tool}`)} body={t(`tool.${tool}_hint`)}>
      <Input label={t(onText ? 'studio.input_text' : 'studio.input_brief')} multiline maxLength={40_000} value={form.input} onChangeText={(input) => set({ input })} style={{ minHeight: 140 }} />
      {!onText ? <Input label={`${t('studio.audience')} (${t('common.optional')})`} maxLength={200} value={form.audience} onChangeText={(audience) => set({ audience })} /> : null}
      {styled ? <Choice label={t('studio.tone')} value={form.tone} onChange={(tone) => set({ tone })} options={TONES.map((value) => ({ value, label: t(`tone.${value}`) }))} /> : null}
      {styled ? <Choice label={t('studio.length')} value={form.length} onChange={(length) => set({ length })} options={LENGTHS.map((value) => ({ value, label: t(`length.${value}`) }))} /> : null}
      {!onText || tool === 'translate' ? <Choice label={t(tool === 'translate' ? 'studio.target_language' : 'studio.language')} value={form.language} onChange={(language) => set({ language })} options={LOCALES.map((value) => ({ value, label: localeNames[value] }))} /> : null}
      {result.busy ? <Btn title={t('common.stop')} onPress={result.stop} /> : <Btn variant="primary" title={t('studio.generate')} disabled={!form.input.trim()} onPress={run} />}
      {result.error ? <ErrorState error={result.error} retry={run} /> : null}
      {result.busy && !result.text ? <ThinkingArc label={t('chat.thinking')} /> : null}
      {result.text ? (
        <Surface>
          {result.busy ? <Markdown text={result.text} /> : <Result text={result.text} onChange={result.setText} />}
          {!result.busy ? (
            <Row>
              <Btn icon={Copy} title={t('common.copy')} onPress={() => copy(result.text)} />
              <Btn icon={Save} title={t('common.save')} busy={save.isPending} onPress={() => save.mutate({ tool, title: firstLine(result.text), content: result.text }, { onSuccess: (doc) => { toast.ok(t('common.saved')); router.replace(`/studio?doc=${doc.id}`); }, onError: toast.error })} />
            </Row>
          ) : null}
        </Surface>
      ) : null}
    </Screen>
  );
}
function Editor({ doc }: { doc: Doc }) {
  const { t } = useUi();
  const toast = useToast();
  const copy = useCopy();
  const save = useSaveDocument();
  const remove = useRemove('documents');
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [deleting, setDeleting] = useState(false);
  const changed = title !== doc.title || content !== doc.content;
  return (
    <Screen back title={isTool(doc.tool) ? t(`tool.${doc.tool}`) : t('tool.draft')}>
      <Input label={t('tasks.title')} maxLength={200} value={title} onChangeText={setTitle} />
      <Surface><Result text={content} onChange={setContent} /></Surface>
      <Row>
        <Btn variant="primary" icon={Save} title={t('common.save')} busy={save.isPending} disabled={!changed || !content.trim()} onPress={() => save.mutate({ id: doc.id, title, content }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error })} />
        <Btn icon={Copy} title={t('common.copy')} onPress={() => copy(content)} />
        <Btn variant="danger" icon={Trash2} title={t('common.delete')} onPress={() => setDeleting(true)} />
      </Row>
      {deleting ? <Confirm title={t('studio.delete_title')} busy={remove.isPending} onClose={() => setDeleting(false)} onConfirm={() => remove.mutate(doc.id, { onSuccess: () => { toast.ok(t('common.deleted')); router.back(); }, onError: toast.error })} /> : null}
    </Screen>
  );
}

export default gated('studio', Studio);
