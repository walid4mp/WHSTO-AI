import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import { radius, type Role } from '@whsto/core';
import { formProblem, type AdminBlock, type AdminForm, type AdminRow, type AdminView, type FormField, type Values, type ViewContext } from '@whsto/core/admin';
import { useUi } from '@/lib/preferences';
import { DateField } from './date-field';
import { TicketSheet } from './ticket';
import { Btn, Choice, Confirm, Forward, Input, Item, QueryView, Row, Sheet, Toggle, Txt, useToast } from './ui';

/** Turns a section's hook into a component of its own, so its state stays with it. */
export const section = (useView: (context: ViewContext) => AdminView) => function Section({ role }: { role: Role }) {
  const { t, locale } = useUi();
  const { query, blocks } = useView({ t, locale, role });
  return <QueryView query={query} rows={6}>{() => <>{blocks.map((b) => <Block key={b.id} block={b} />)}</>}</QueryView>;
};

export function Block({ block: b }: { block: AdminBlock }) {
  const { t } = useUi();
  const [adding, setAdding] = useState(false);
  // Kept here and not with its row: an answered request leaves the list of open ones while it is still being read.
  const [ticket, setTicket] = useState<{ id: string; title: string } | null>(null);
  return (
    <View style={{ gap: 10 }}>
      {b.title ? <Txt v="lead" w={600} accessibilityRole="header">{b.title}</Txt> : null}
      {b.hint ? <Txt c="muted">{b.hint}</Txt> : null}
      {b.add ? <Btn title={b.add.label} onPress={() => setAdding(true)} /> : null}
      {b.choice ? <Choice value={b.choice.value} options={b.choice.options} onChange={b.choice.set} /> : null}
      {b.search ? <Input value={b.search.value} onChangeText={b.search.set} placeholder={b.search.label} accessibilityLabel={b.search.label} autoCorrect={false} /> : null}
      {b.image ? <Image source={{ uri: b.image.url }} accessibilityLabel={b.image.alt} style={{ width: '100%', aspectRatio: 3 / 2, borderRadius: radius.md }} contentFit="contain" /> : null}
      {b.stats ? <View>{b.stats.map((s, i) => <Item key={s.label} last={i === b.stats!.length - 1 && !b.rows}><Txt style={{ flex: 1 }}>{s.label}</Txt><Txt w={600}>{s.value}</Txt></Item>)}</View> : null}
      {b.bars ? <Bars bars={b.bars} /> : null}
      {b.form ? <Form key={JSON.stringify(b.form.values)} form={b.form} /> : null}
      {b.rows?.length ? <View>{b.rows.map((r, i) => <Line key={r.id} row={r} last={i === b.rows!.length - 1} onTicket={() => setTicket({ id: r.ticket!, title: r.title })} />)}</View> : b.rows && b.empty ? <Txt c="muted">{b.empty}</Txt> : null}
      {b.more ? <Btn title={t('common.load_more')} busy={b.more.busy} onPress={b.more.load} /> : null}
      {adding && b.add ? <Sheet title={b.add.form.title} onClose={() => setAdding(false)}><Form form={b.add.form} done={() => setAdding(false)} /></Sheet> : null}
      {ticket ? <TicketSheet {...ticket} staff onClose={() => setTicket(null)} /> : null}
    </View>
  );
}

function Bars({ bars }: { bars: NonNullable<AdminBlock['bars']> }) {
  const { p } = useUi();
  const top = Math.max(1, ...bars.map((x) => x.value));
  const step = Math.ceil(bars.length / 10);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: bars.length > 30 ? 1 : 4, height: 130 }}>
      {bars.map((x, i) => (
        <View key={x.id} accessible accessibilityLabel={x.label} style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ width: '100%', height: Math.max(2, (x.value / top) * 100), backgroundColor: p.violet, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
          <View style={{ height: 20, width: 24, alignItems: 'center' }}>{i % step ? null : <Txt v="caption" c="muted">{x.short}</Txt>}</View>
        </View>
      ))}
    </View>
  );
}

function Line({ row: r, last, onTicket }: { row: AdminRow; last: boolean; onTicket: () => void }) {
  const { t } = useUi();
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
  const words = (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt w={500}>{r.title}</Txt>{r.text ? <Txt v="caption" c="muted">{r.text}</Txt> : null}{r.meta ? <Txt v="caption" c="muted">{r.meta}</Txt> : null}
    </View>
  );
  const tag = r.tag ? <Txt v="caption" c={r.tag.tone === 'bad' ? 'danger' : r.tag.tone === 'ok' ? 'success' : r.tag.tone === 'now' ? 'gold' : 'muted'}>{r.tag.text}</Txt> : null;
  const press = r.ticket ? onTicket : r.form ? () => setOpen('form') : null;
  // A switch carries the name itself, so the row does not repeat it.
  const body = r.toggle ? (
    <View style={{ flex: 1, gap: 4 }}>
      <Toggle label={r.toggle.label} value={r.toggle.on} disabled={busy} onChange={(on) => void run(() => r.toggle!.change(on))} />
      {r.toggle.label !== r.title ? <Txt w={500}>{r.title}</Txt> : null}
      {r.text ? <Txt v="caption" c="muted">{r.text}</Txt> : null}{r.meta ? <Txt v="caption" c="muted">{r.meta}</Txt> : null}{tag}
      {r.act ? <Btn title={r.act.label} busy={busy} onPress={() => void run(r.act!.run)} /> : null}
    </View>
  ) : <>{words}{tag}{press ? <Forward /> : null}</>;
  return (
    <>
      <Item last={last && !(r.act && !r.toggle)} {...(press ? { onPress: press, label: r.title } : {})}>{body}</Item>
      {r.act && !r.toggle ? <Row style={{ paddingBottom: 12 }}><Btn title={r.act.label} variant={r.act.danger ? 'danger' : 'quiet'} busy={busy && !open} onPress={() => (r.act!.confirm ? setOpen('ask') : void run(r.act!.run))} /></Row> : null}
      {open === 'form' && r.form ? <Sheet title={r.form.title} onClose={() => setOpen(null)}><Form form={r.form} done={() => setOpen(null)} /></Sheet> : null}
      {open === 'ask' && r.act ? <Confirm title={`${r.act.label}: ${r.title}`} body={r.act.confirm!} action={r.act.label} busy={busy} onClose={() => setOpen(null)} onConfirm={() => void run(r.act!.run)} /> : null}
    </>
  );
}

function Form({ form, done }: { form: AdminForm; done?: () => void }) {
  const { t } = useUi();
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
    <View style={{ gap: 14 }}>
      {form.fields.filter((f) => !f.when || f.when(values)).map((f) => (
        <Entry key={f.key} field={f} value={values[f.key] ?? ''} wrong={wrong === f.key} set={(v) => setValues((all: Values) => ({ ...all, [f.key]: v }))} />
      ))}
      <Btn variant="primary" title={form.submit ?? t('common.save')} busy={busy} onPress={() => void save()} />
      {asking ? <Sheet title={form.title} onClose={() => setAsking(null)}><Txt>{asking}</Txt><Btn variant="primary" title={form.submit ?? t('common.save')} busy={busy} onPress={() => void save(true)} /></Sheet> : null}
    </View>
  );
}

function Entry({ field: f, value, set, wrong }: { field: FormField; value: string | boolean; set: (v: string | boolean) => void; wrong: boolean }) {
  const { t } = useUi();
  if (f.type === 'switch') return <Toggle label={f.label} value={value === true} onChange={set} />;
  const text = String(value);
  const label = f.optional ? `${f.label} (${t('common.optional')})` : f.label;
  const error = wrong ? t('admin.fix') : null;
  if (f.type === 'choice') return <Choice label={label} value={text} options={f.options!} onChange={set} />;
  if (f.type === 'date') return <DateField label={label} value={text || null} clearable onChange={(iso) => set(iso ?? '')} error={error} />;
  return <Input label={label} hint={f.hint} error={error} value={text} onChangeText={set} maxLength={f.max} multiline={f.type === 'long'} {...(f.type === 'number' && !f.signed ? { inputMode: 'decimal' as const } : {})} />;
}
