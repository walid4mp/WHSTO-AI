'use client';
import { Pencil, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { fromLocalInput, toLocalInput, type Role } from '@whsto/core';
import { formProblem, type AdminBlock, type AdminForm, type AdminRow, type AdminView, type FormField, type Values, type ViewContext } from '@whsto/core/admin';
import { Button, Confirm, Dialog, Field, IconButton, QueryView, Segmented, Switch, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';
import { TicketDialog } from '../ticket';

/** Turns a section's hook into a component of its own, so its state stays with it. */
export const section = (useView: (context: ViewContext) => AdminView) => function Section({ role }: { role: Role }) {
  const { t, locale } = usePreferences();
  const { query, blocks } = useView({ t, locale, role });
  return <QueryView query={query} rows={6}>{() => <>{blocks.map((b) => <Block key={b.id} block={b} />)}</>}</QueryView>;
};

export function Block({ block: b }: { block: AdminBlock }) {
  const { t } = usePreferences();
  const id = useId();
  const [adding, setAdding] = useState(false);
  // Kept here and not with its row: an answered request leaves the list of open ones while it is still being read.
  const [ticket, setTicket] = useState<{ id: string; title: string } | null>(null);
  return (
    <section className="admin-block" {...(b.title ? { 'aria-labelledby': id } : {})}>
      {b.title || b.add ? (
        <header>
          {b.title ? <h2 id={id}>{b.title}</h2> : <span />}
          {b.add ? <Button icon={Plus} onClick={() => setAdding(true)}>{b.add.label}</Button> : null}
        </header>
      ) : null}
      {b.hint ? <p className="muted">{b.hint}</p> : null}
      {b.choice ? <div><Segmented label={b.choice.label} value={b.choice.value} options={b.choice.options} onChange={b.choice.set} /></div> : null}
      {b.search ? <input type="search" className="input" value={b.search.value} onChange={(e) => b.search!.set(e.target.value)} placeholder={b.search.label} aria-label={b.search.label} /> : null}
      {b.image ? <img className="admin-picture" src={b.image.url} alt={b.image.alt} /> : null}
      {b.stats ? <dl className="stats">{b.stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl> : null}
      {b.bars ? <Bars bars={b.bars} /> : null}
      {b.form ? <Form key={JSON.stringify(b.form.values)} form={b.form} /> : null}
      {b.rows?.length ? <ul className="list">{b.rows.map((r) => <Line key={r.id} row={r} onTicket={() => setTicket({ id: r.ticket!, title: r.title })} />)}</ul> : b.rows && b.empty ? <p className="muted">{b.empty}</p> : null}
      {b.more ? <div><Button busy={b.more.busy} onClick={b.more.load}>{t('common.load_more')}</Button></div> : null}
      {adding && b.add ? <Dialog title={b.add.form.title} onClose={() => setAdding(false)}><Form form={b.add.form} done={() => setAdding(false)} /></Dialog> : null}
      {ticket ? <TicketDialog {...ticket} staff onClose={() => setTicket(null)} /> : null}
    </section>
  );
}

function Bars({ bars }: { bars: NonNullable<AdminBlock['bars']> }) {
  const top = Math.max(1, ...bars.map((x) => x.value));
  const few = bars.length <= 14;
  const step = Math.ceil(bars.length / 14);
  return (
    <ol className="bars">
      {bars.map((x, i) => (
        <li key={x.id} title={x.label}>
          {few ? <span aria-hidden="true">{x.value || ''}</span> : null}
          <i style={{ blockSize: `${(x.value / top) * 100}%` }} />
          <span className="sr-only">{x.label}</span>
          <time aria-hidden="true">{i % step ? '' : x.short}</time>
        </li>
      ))}
    </ol>
  );
}

function Line({ row: r, onTicket }: { row: AdminRow; onTicket: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const [open, setOpen] = useState<'form' | 'ask' | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      toast.ok(t('common.saved'));
      setOpen(null);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const words = <span className="grow"><b><bdi>{r.title}</bdi></b>{r.text ? <small className="muted" dir="auto">{r.text}</small> : null}{r.meta ? <small className="muted">{r.meta}</small> : null}</span>;
  const tone = { ok: 'tag tag-ok', bad: 'tag tag-high', now: 'tag tag-now' } as const;
  return (
    <li className="admin-line">
      {r.ticket ? <button type="button" className="row-button grow" onClick={onTicket}>{words}</button> : words}
      {r.tag ? <span className={r.tag.tone ? tone[r.tag.tone] : 'tag'}>{r.tag.text}</span> : null}
      {r.act ? <Button variant={r.act.danger ? 'danger' : 'quiet'} busy={busy && !open} onClick={() => (r.act!.confirm ? setOpen('ask') : void run(r.act!.run))}>{r.act.label}</Button> : null}
      {r.form ? <IconButton icon={Pencil} label={`${t('admin.edit')}: ${r.title}`} onClick={() => setOpen('form')} /> : null}
      {r.toggle ? <span className="bare-switch"><Switch label={r.toggle.label} checked={r.toggle.on} disabled={busy} onChange={(on) => void run(() => r.toggle!.change(on))} /></span> : null}
      {open === 'form' && r.form ? <Dialog title={r.form.title} onClose={() => setOpen(null)}><Form form={r.form} done={() => setOpen(null)} /></Dialog> : null}
      {open === 'ask' && r.act ? <Confirm title={`${r.act.label}: ${r.title}`} body={r.act.confirm!} action={r.act.label} busy={busy} onClose={() => setOpen(null)} onConfirm={() => void run(r.act!.run)} /> : null}
    </li>
  );
}

function Form({ form, done }: { form: AdminForm; done?: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const [values, setValues] = useState(form.values);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const save = async (sure = false) => {
    const problem = formProblem(form, values);
    setWrong(problem);
    if (problem) return;
    setBusy(true);
    try {
      if (form.confirm && !sure) return setAsking(await form.confirm(values));
      setAsking(null);
      await form.send(values);
      toast.ok(t('common.saved'));
      done?.();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="admin-form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {form.fields.filter((f) => !f.when || f.when(values)).map((f) => (
        <Entry key={f.key} field={f} value={values[f.key] ?? ''} wrong={wrong === f.key} set={(v) => setValues((all: Values) => ({ ...all, [f.key]: v }))} />
      ))}
      <footer className="dialog-actions">
        {done ? <Button onClick={done}>{t('common.cancel')}</Button> : null}
        <Button type="submit" variant="primary" busy={busy}>{form.submit ?? t('common.save')}</Button>
      </footer>
      {asking ? <Dialog title={form.title} onClose={() => setAsking(null)}><p>{asking}</p><footer className="dialog-actions"><Button onClick={() => setAsking(null)}>{t('common.cancel')}</Button><Button variant="primary" busy={busy} onClick={() => void save(true)}>{form.submit ?? t('common.save')}</Button></footer></Dialog> : null}
    </form>
  );
}

function Entry({ field: f, value, set, wrong }: { field: FormField; value: string | boolean; set: (v: string | boolean) => void; wrong: boolean }) {
  const { t } = usePreferences();
  if (f.type === 'switch') return <Switch label={f.label} checked={value === true} onChange={set} />;
  const text = String(value);
  const label = f.optional ? `${f.label} (${t('common.optional')})` : f.label;
  const own = { className: 'input', dir: text ? ('auto' as const) : undefined, maxLength: f.max };
  return (
    <Field label={label} {...(f.hint ? { hint: f.hint } : {})} error={wrong ? t('admin.fix') : null}>
      {f.type === 'choice' ? <select className="input" value={text} onChange={(e) => set(e.target.value)}>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : f.type === 'long' ? <textarea {...own} rows={3} value={text} onChange={(e) => set(e.target.value)} />
          : f.type === 'date' ? <input className="input" type="datetime-local" value={toLocalInput(text || null)} onChange={(e) => set(fromLocalInput(e.target.value) ?? '')} />
            : <input {...own} inputMode={f.type === 'number' && !f.signed ? 'decimal' : undefined} value={text} onChange={(e) => set(e.target.value)} />}
    </Field>
  );
}
