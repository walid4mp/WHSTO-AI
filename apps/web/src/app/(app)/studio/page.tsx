'use client';
import {
  Briefcase, Copy, FileText, Lightbulb, Languages, Mail, Megaphone, Newspaper, NotebookPen, PenLine, Save, ShoppingBag, SpellCheck, Sparkles, Target, Trash2, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  formatMoment, LENGTHS, LOCALES, localeNames, STUDIO_TEXT_TOOLS, STUDIO_TOOLS, TONES, type Doc, type Locale, type StudioTool,
} from '@whsto/core';
import { useDocuments, useRemove, useSaveDocument, useTextStream } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { Prose } from '@/components/prose';
import { Button, Confirm, ErrorState, Field, PageHeader, QueryView, Segmented, useCopy, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

const ICONS: Record<StudioTool, LucideIcon> = {
  article: Newspaper, email: Mail, post: Megaphone, product: ShoppingBag, summary: NotebookPen, rewrite: PenLine,
  proofread: SpellCheck, translate: Languages, report: Briefcase, plan: Target, ideas: Lightbulb, creative: Sparkles,
};
const isTool = (value: string | null): value is StudioTool => STUDIO_TOOLS.includes(value as StudioTool);

export default function StudioPage() {
  const params = useSearchParams();
  const documents = useDocuments();
  const tool = params.get('tool');
  const id = params.get('doc');
  if (isTool(tool)) return <Tool key={tool} tool={tool} />;
  if (id) return <div className="content"><QueryView query={documents}>{(list) => { const doc = list.find((d) => d.id === id); return doc ? <Editor key={id} doc={doc} /> : <ErrorState error={{ code: 'not_found' }} />; }}</QueryView></div>;
  return <Overview />;
}

function Overview() {
  const { t, locale } = usePreferences();
  const documents = useDocuments();
  return (
    <div className="content">
      <PageHeader title={t('studio.title')} body={t('studio.body')} />
      <nav className="tools" aria-label={t('studio.title')}>
        {STUDIO_TOOLS.map((x) => {
          const Icon = ICONS[x];
          return <Link key={x} href={`/studio?tool=${x}`} className="tool"><Icon size={22} aria-hidden="true" /><span><b>{t(`tool.${x}`)}</b><small>{t(`tool.${x}_hint`)}</small></span></Link>;
        })}
      </nav>
      <section>
        <h2>{t('studio.saved')}</h2>
        <QueryView query={documents} rows={3}>
          {(list) => list.length ? (
            <ul className="list">
              {list.map((d) => (
                <li key={d.id}>
                  <FileText size={20} className="muted" aria-hidden="true" />
                  <Link href={`/studio?doc=${d.id}`} className="plain grow">
                    <div className="truncate" dir="auto">{d.title || d.content.slice(0, 80)}</div>
                    <span className="tag">{isTool(d.tool) ? t(`tool.${d.tool}`) : t('tool.draft')}, {formatMoment(d.updated_at, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="muted">{t('studio.saved_empty')}</p>}
        </QueryView>
      </section>
    </div>
  );
}

/** The result as rendered text or as an editable source. */
function Result({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const { t } = usePreferences();
  const [view, setView] = useState<'preview' | 'edit'>('preview');
  return (
    <>
      <div><Segmented label={t('studio.result')} value={view} onChange={setView} options={[{ value: 'preview', label: t('studio.preview') }, { value: 'edit', label: t('studio.edit') }]} /></div>
      {view === 'edit' ? <textarea className="input" dir={text ? 'auto' : undefined} aria-label={t('studio.result')} value={text} onChange={(e) => onChange(e.target.value)} /> : <Prose text={text} />}
    </>
  );
}

const firstLine = (text: string) => (text.split('\n').find((l) => l.trim()) ?? '').replace(/^[#*\s]+|[*\s]+$/g, '').slice(0, 120);

function Tool({ tool }: { tool: StudioTool }) {
  const { t, locale } = usePreferences();
  const router = useRouter();
  const toast = useToast();
  const copy = useCopy();
  const save = useSaveDocument();
  const result = useTextStream('/v1/studio');
  const onText = STUDIO_TEXT_TOOLS.includes(tool);
  const [form, setForm] = useState({ input: '', audience: '', tone: 'neutral' as (typeof TONES)[number], length: 'medium' as (typeof LENGTHS)[number], language: locale as Locale });
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const run = () => void result.start({ ...form, tool, input: form.input.trim() });
  const styled = tool !== 'proofread' && tool !== 'translate';
  const showLanguage = !onText || tool === 'translate';
  return (
    <div className="content wide">
      <PageHeader title={t(`tool.${tool}`)} body={t(`tool.${tool}_hint`)}><Link className="button button-quiet" href="/studio">{t('common.back')}</Link></PageHeader>
      <div className="studio">
        <form className="form" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <Field label={t(onText ? 'studio.input_text' : 'studio.input_brief')}>
            <textarea className="input" dir={form.input ? 'auto' : undefined} required autoFocus maxLength={40_000} rows={onText ? 10 : 6} value={form.input} onChange={(e) => set({ input: e.target.value })} />
          </Field>
          {!onText ? <Field label={`${t('studio.audience')} (${t('common.optional')})`}><input className="input" dir={form.audience ? 'auto' : undefined} maxLength={200} value={form.audience} onChange={(e) => set({ audience: e.target.value })} /></Field> : null}
          <div className="form-pair">
            {styled ? <Field label={t('studio.tone')}><select className="input" value={form.tone} onChange={(e) => set({ tone: e.target.value as typeof form.tone })}>{TONES.map((x) => <option key={x} value={x}>{t(`tone.${x}`)}</option>)}</select></Field> : null}
            {styled ? <Field label={t('studio.length')}><select className="input" value={form.length} onChange={(e) => set({ length: e.target.value as typeof form.length })}>{LENGTHS.map((x) => <option key={x} value={x}>{t(`length.${x}`)}</option>)}</select></Field> : null}
            {showLanguage ? <Field label={t(tool === 'translate' ? 'studio.target_language' : 'studio.language')}><select className="input" value={form.language} onChange={(e) => set({ language: e.target.value as Locale })}>{LOCALES.map((x) => <option key={x} value={x}>{localeNames[x]}</option>)}</select></Field> : null}
          </div>
          {result.busy ? <Button onClick={result.stop}>{t('common.stop')}</Button> : <Button variant="primary" type="submit" disabled={!form.input.trim()}>{t('studio.generate')}</Button>}
        </form>
        <section className="surface studio-result" aria-label={t('studio.result')} aria-busy={result.busy}>
          {result.error ? <ErrorState error={result.error} retry={run} /> : null}
          {result.busy && !result.text ? <ThinkingArc label={t('chat.thinking')} /> : null}
          {result.text ? (result.busy ? <Prose text={result.text} /> : <Result text={result.text} onChange={result.setText} />) : !result.busy && !result.error ? <p className="muted">{t('studio.result_empty')}</p> : null}
          {result.text && !result.busy ? (
            <div className="row">
              <Button icon={Copy} onClick={() => copy(result.text)}>{t('common.copy')}</Button>
              <Button icon={Save} busy={save.isPending} onClick={() => save.mutate({ tool, title: firstLine(result.text), content: result.text }, {
                onSuccess: (doc) => { toast.ok(t('common.saved')); router.replace(`/studio?doc=${doc.id}`); }, onError: toast.error,
              })}>{t('common.save')}</Button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Editor({ doc }: { doc: Doc }) {
  const { t } = usePreferences();
  const router = useRouter();
  const toast = useToast();
  const copy = useCopy();
  const save = useSaveDocument();
  const remove = useRemove('documents');
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [deleting, setDeleting] = useState(false);
  const changed = title !== doc.title || content !== doc.content;
  return (
    <>
      <PageHeader title={isTool(doc.tool) ? t(`tool.${doc.tool}`) : t('tool.draft')}><Link className="button button-quiet" href="/studio">{t('common.back')}</Link></PageHeader>
      <Field label={t('tasks.title')}><input className="input" dir={title ? 'auto' : undefined} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <section className="surface studio-result"><Result text={content} onChange={setContent} /></section>
      <div className="row">
        <Button variant="primary" icon={Save} busy={save.isPending} disabled={!changed || !content.trim()} onClick={() => save.mutate({ id: doc.id, title, content }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error })}>{t('common.save')}</Button>
        <Button icon={Copy} onClick={() => copy(content)}>{t('common.copy')}</Button>
        <Button variant="danger" icon={Trash2} onClick={() => setDeleting(true)}>{t('common.delete')}</Button>
      </div>
      {deleting ? <Confirm title={t('studio.delete_title')} busy={remove.isPending} onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate(doc.id, { onSuccess: () => { toast.ok(t('common.deleted')); router.replace('/studio'); }, onError: toast.error })} /> : null}
    </>
  );
}
