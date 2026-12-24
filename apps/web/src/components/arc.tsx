'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { arcPath, arcPoint, dayDifference, dayFraction, formatTime, type Reminder, type Task } from '@whsto/core';
import { usePreferences } from '@/lib/preferences';

const HEIGHT = 96;

function useWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** Today as a horizon: the lit part has passed, dots are tasks and reminders, gold is now. */
export function DayArc({ tasks, reminders }: { tasks: Task[]; reminders: Reminder[] }) {
  const { t, locale, rtl } = usePreferences();
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const today = (iso: string | null) => iso !== null && dayDifference(new Date(iso), now) === 0;
  const items = [
    ...tasks.filter((x) => x.status !== 'done' && today(x.due_at)).map((x) => ({ id: x.id, title: x.title, at: new Date(x.due_at!), href: '/tasks' })),
    ...reminders.filter((x) => x.status === 'active' && today(x.remind_at)).map((x) => ({ id: x.id, title: x.title, at: new Date(x.remind_at), href: '/reminders' })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const fraction = dayFraction(now);
  const position = (f: number) => arcPoint(f, width, HEIGHT, rtl);
  const dot = position(fraction);
  // Runs past the ends of the line so the glow is not cut off there.
  const clip = rtl ? { x: dot.x, width: width - dot.x + 40 } : { x: -40, width: dot.x + 40 };
  return (
    <div className="day-arc" ref={box} role="group" aria-label={t('home.arc_label')}>
      {width > 0 ? (
        <>
          <svg width={width} height={HEIGHT + 24} viewBox={`0 -12 ${width} ${HEIGHT + 24}`} aria-hidden="true">
            <clipPath id="day-passed"><rect x={clip.x} y={-20} width={clip.width} height={HEIGHT + 40} /></clipPath>
            <path className="arc-rest" d={arcPath(width, HEIGHT)} />
            <path className="arc-glow" d={arcPath(width, HEIGHT)} clipPath="url(#day-passed)" />
            <path className="arc-passed" d={arcPath(width, HEIGHT)} clipPath="url(#day-passed)" />
          </svg>
          {items.map((item) => {
            const p = position(dayFraction(item.at));
            return (
              <Link key={item.id} href={item.href} className={item.at < now ? 'arc-item arc-item-past' : 'arc-item'}
                style={{ left: p.x, top: p.y + 12 }} aria-label={`${formatTime(item.at, locale)} ${item.title}`}>
                <span className="arc-tip"><b>{formatTime(item.at, locale)}</b> <bdi>{item.title}</bdi></span>
              </Link>
            );
          })}
          <span className="arc-now" style={{ left: dot.x, top: dot.y + 12 }}><time>{formatTime(now, locale)}</time></span>
        </>
      ) : null}
      {items.length === 0 ? <p className="arc-empty muted">{t('home.arc_empty')}</p> : null}
    </div>
  );
}

/** The small arc shown while an answer is prepared. */
export function ThinkingArc({ label }: { label: string }) {
  return (
    <span className="thinking" role="status">
      <svg width="40" height="16" viewBox="0 0 40 16" aria-hidden="true">
        <path d="M2 14 Q20 -10 38 14" />
        <circle r="3" />
      </svg>
      {label}
    </span>
  );
}

export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking';
/** The horizon as a voice: it swells with the microphone and breathes while speaking. */
export function VoiceArc({ state, level }: { state: VoiceState; level: RefObject<number> }) {
  const lines = useRef<(SVGPathElement | null)[]>([]);
  const dot = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let shown = 0;
    const draw = (time: number) => {
      const target = state === 'listening' ? level.current : state === 'speaking' ? 0.35 + 0.2 * Math.sin(time / 210) * Math.sin(time / 340) : 0;
      shown += ((still && state === 'speaking' ? 0.3 : target) - shown) * 0.14;
      lines.current.forEach((line, i) => {
        const peak = 180 - 110 * (1 + shown * (1.5 - i * 0.35)) + i * 14;
        line?.setAttribute('d', `M0 180 Q300 ${2 * peak - 180} 600 180`);
      });
      const at = state === 'processing' && !still ? (Math.sin(time / 700) + 1) / 2 : 0.5;
      const height = 110 * (1 + shown * 1.5);
      dot.current?.setAttribute('cx', String(600 * at));
      dot.current?.setAttribute('cy', String(180 - 4 * height * at * (1 - at)));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [state, level]);
  return (
    <svg className={`voice-arc voice-${state}`} viewBox="0 -110 600 300" aria-hidden="true">
      {[0, 1, 2].map((i) => <path key={i} ref={(el) => { lines.current[i] = el; }} style={{ opacity: 1 - i * 0.34 }} />)}
      <circle ref={dot} r="9" />
    </svg>
  );
}
