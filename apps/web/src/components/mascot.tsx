'use client';
import { AlarmClock, Eye, EyeOff, Files, Globe, ListTodo, MessageSquare, Mic, Minimize2, PenLine, Shirt, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import type { MessageKey, ReactionId } from '@whsto/core';
import type { Mascot } from '@whsto/mascot/pictures';
import { freeTop } from '@whsto/mascot/place';
import { afterAnswer, isLoop, isReaction, loopFor, onReact, SECONDS, type MascotState } from '@whsto/mascot/states';
import { asset } from '@/lib/base';
import { useLook } from '@/lib/character';
import { usePreferences } from '@/lib/preferences';
import { Button, Dialog, useToast } from './ui';

type Load = (host: HTMLElement) => Promise<Mascot>;
/** The code and the model load after the page, and nothing waits for them. */
function useMascot(load: Load, state: MascotState, onReady?: (shown: boolean) => void, mouth?: RefObject<number | null>) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<Mascot | null>(null);
  const wanted = useRef(state);
  const { outfit } = useLook();
  const worn = useRef(outfit);
  const ready = useRef(onReady);
  useEffect(() => {
    let gone = false;
    load(host.current!).then((mascot) => {
      if (gone) return mascot.dispose();
      live.current = mascot;
      mascot.wear(worn.current);
      mascot.set(wanted.current);
      ready.current?.(true);
    }, () => ready.current?.(false));
    return () => {
      gone = true;
      live.current?.dispose();
      live.current = null;
    };
  }, [load]);
  useEffect(() => {
    wanted.current = isLoop(state) ? state : 'idle';
    // After a one-off it rests, instead of going back to the thinking or speaking before it.
    if (!isLoop(state)) live.current?.set('idle');
    live.current?.set(state);
    if (!live.current) wanted.current = state;
  }, [state]);
  useEffect(() => {
    worn.current = outfit;
    live.current?.wear(outfit);
  }, [outfit]);
  // The mouth follows the voice, without drawing the page again.
  useEffect(() => {
    if (!mouth) return;
    let frame = 0;
    const look = () => {
      live.current?.setMouth(mouth.current);
      frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [mouth]);
  useEffect(() => onReact((once) => { if (live.current) live.current.set(once); else wanted.current = once; }), []);
  return host;
}

// Read once: a new chat soon replaces the address.
export const forced = (typeof location === 'undefined' ? 'auto' : /[?&]mascot=(3d|image)\b/.exec(location.search)?.[1] ?? 'auto') as 'auto' | '3d' | 'image';
const stage = (pedestal: boolean): Load => async (host) =>
  (await import('@whsto/mascot')).createMascot(host, { assets: asset('/mascot'), pedestal, follow: true, mode: forced, light: document.documentElement.dataset.theme === 'light' });
const plain = stage(false);
const raised = stage(true);
const small: Load = async (host) => new (await import('@whsto/mascot/pictures')).Pictures(host, { assets: asset('/mascot'), mini: true });

/** The character in 3D, or as animated pictures on devices that cannot carry it. Decorative: the text beside it says the same. */
interface StageProps { state: MascotState; className: string; pedestal?: boolean; mouth?: RefObject<number | null> }
export function MascotStage(props: StageProps) {
  return usePreferences().mascot ? <Stage {...props} /> : null;
}
/** The same, for a page about the character, where it is shown even if it is hidden elsewhere. */
export function Stage({ state, className, pedestal = false, mouth }: StageProps) {
  return <div ref={useMascot(pedestal ? raised : plain, state, undefined, mouth)} className={`mascot ${className}`} data-state={state} aria-hidden="true" />;
}
function Mini({ state }: { state: MascotState }) {
  return <div ref={useMascot(small, state)} className="mascot" data-state={state} aria-hidden="true" />;
}

/** Comes out over the chat to act a reaction, then leaves. Kept ready but not drawn in between, so the next one starts at once. */
export function ReactionStage() {
  const { mascot } = usePreferences();
  // `n` counts the reactions, so asking for the same one twice shows it twice.
  const [act, setAct] = useState<{ id: ReactionId; first: ReactionId; n: number; shown: boolean } | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => onReact((state) => {
    if (isReaction(state)) setAct((now) => ({ id: state, first: now?.first ?? state, n: (now?.n ?? 0) + 1, shown: true }));
  }), []);
  const { id, n } = act ?? {};
  useEffect(() => {
    if (!id || !loaded) return;
    const timer = setTimeout(() => setAct((now) => now && { ...now, shown: false }), SECONDS[id] * 1000);
    return () => clearTimeout(timer);
  }, [id, n, loaded]);
  if (!mascot || !act) return null;
  return (
    <div className="reaction-stage" data-reaction={act.shown ? act.id : undefined} aria-hidden="true">
      <ReactionActor first={act.first} onReady={(ok) => (ok ? setLoaded(true) : setAct(null))} />
    </div>
  );
}
function ReactionActor({ first, onReady }: { first: ReactionId; onReady: (shown: boolean) => void }) {
  return <div ref={useMascot(plain, first, onReady)} className="mascot" />;
}

/** Beside the title of a chat: thinks, writes, reads aloud, and reacts to how the answer ended. */
export function ChatMascot({ busy, writing, reading, failed }: { busy: boolean; writing: boolean; reading: boolean; failed: boolean }) {
  const { mascot } = usePreferences();
  const [was, setWas] = useState(busy);
  const [end, setEnd] = useState<MascotState | null>(null);
  if (was !== busy) {
    setWas(busy);
    setEnd(busy ? null : afterAnswer(failed));
  }
  if (!mascot) return null;
  const state = loopFor({ thinking: busy, speaking: writing || reading });
  return <div className="mascot-head"><Mini state={state === 'idle' && end ? end : state} /></div>;
}

const CARDS: { href: string; label: MessageKey; icon: LucideIcon }[] = [
  { href: '/chat', label: 'nav.new_chat', icon: MessageSquare },
  { href: '/voice', label: 'nav.voice', icon: Mic },
  { href: '/vision', label: 'nav.vision', icon: Eye },
  { href: '/files', label: 'nav.files', icon: Files },
  { href: '/studio', label: 'nav.studio', icon: PenLine },
  { href: '/search', label: 'nav.search', icon: Globe },
  { href: '/tasks', label: 'nav.tasks', icon: ListTodo },
  { href: '/reminders', label: 'nav.reminders', icon: AlarmClock },
  { href: '/character', label: 'nav.character', icon: Shirt },
];
const PLACE = 'whsto.mascot.place';
/** Side of the screen, height from 0 (top) to 1 (bottom), and whether it is a small button. */
interface Place { side: 'start' | 'end'; y: number; small: boolean }
function readPlace(): Place {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE) ?? '') as Partial<Place>;
    return { side: p.side === 'start' ? 'start' : 'end', y: Math.min(1, Math.max(0, Number(p.y ?? 1))) || 0, small: p.small === true };
  } catch {
    return { side: 'end', y: 1, small: false };
  }
}

/** Follows the user between pages. The chat and voice pages have their own, and administration needs its room. */
export function Assistant({ path }: { path: string }) {
  const { mascot } = usePreferences();
  return mascot && !['/chat', '/voice', '/admin', '/character'].includes(path) ? <Floating /> : null;
}

const HEAD = 64;
const FOOT = 96;
/** Links, buttons and fields on one side of the screen. */
const controls = (left: number, right: number) => [...document.querySelectorAll('main :is(a, button, input, textarea, select, summary, [tabindex="0"])')]
  .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.right > left && r.left < right);

function Floating() {
  const { t, rtl, setMascot } = usePreferences();
  const toast = useToast();
  const [place, setPlace] = useState(readPlace);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<MascotState>('idle');
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const from = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [typing, setTyping] = useState(false);
  const [spot, setSpot] = useState<{ top: number; blocked: boolean } | null>(null);
  const size = place.small ? 44 : 84;
  const right = (place.side === 'end') === !rtl;

  useEffect(() => {
    let timer = 0;
    const look = () => {
      const wanted = HEAD + (innerHeight - HEAD - FOOT - size) * place.y;
      const left = right ? innerWidth - size - 12 : 12;
      const top = freeTop(wanted, { first: HEAD, last: innerHeight - FOOT - size, size }, controls(left, left + size));
      setSpot((now) => (now && now.top === (top ?? wanted) && now.blocked === (top === null) ? now : { top: top ?? wanted, blocked: top === null }));
    };
    const soon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(look, 120);
    };
    look();
    const changes = new MutationObserver(soon);
    changes.observe(document.getElementById('main')!, { childList: true, subtree: true });
    addEventListener('scroll', soon, { passive: true, capture: true });
    addEventListener('resize', soon);
    return () => {
      clearTimeout(timer);
      changes.disconnect();
      removeEventListener('scroll', soon, { capture: true });
      removeEventListener('resize', soon);
    };
  }, [place, right, size]);

  // An on-screen keyboard leaves little room, so it steps aside while someone types on a touch screen.
  useEffect(() => {
    const look = () => setTyping(matchMedia('(pointer: coarse)').matches && Boolean(document.activeElement?.matches('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]')));
    document.addEventListener('focusin', look);
    document.addEventListener('focusout', look);
    return () => {
      document.removeEventListener('focusin', look);
      document.removeEventListener('focusout', look);
    };
  }, []);

  const keep = (next: Place) => {
    setPlace(next);
    try {
      localStorage.setItem(PLACE, JSON.stringify(next));
    } catch {
      // Private browsing: it returns to its corner next time.
    }
  };
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return;
    const box = e.currentTarget.getBoundingClientRect();
    from.current = { x: e.clientX, y: e.clientY, left: box.left, top: box.top, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const start = from.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 6) return;
    start.moved = true;
    setState('walk');
    setDrag({ x: Math.min(innerWidth - size, Math.max(0, start.left + dx)), y: Math.min(innerHeight - size, Math.max(0, start.top + dy)) });
  };
  const up = () => {
    if (drag) {
      const onRight = drag.x + size / 2 > innerWidth / 2;
      keep({ ...place, side: onRight === !rtl ? 'end' : 'start', y: Math.min(1, Math.max(0, (drag.y - HEAD) / (innerHeight - HEAD - FOOT - size))) });
    }
    setDrag(null);
    setState('idle');
  };
  const aside = (typing || spot?.blocked === true) && !open;
  const style: CSSProperties = drag ? { left: drag.x, top: drag.y } : {
    left: right ? `calc(100vw - ${size + 12}px)` : 12, top: spot?.top ?? 0, visibility: spot ? 'visible' : 'hidden',
    ...(aside ? { translate: `${right ? 75 : -75}% 0` } : {}),
  };
  return (
    <>
      <button type="button" className={place.small ? 'assistant assistant-small' : 'assistant'} style={style} aria-label={t(place.small ? 'mascot.restore' : 'mascot.open')}
        data-dragging={drag ? '' : undefined} data-tucked={aside ? '' : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={() => {
          const moved = from.current?.moved;
          from.current = null;
          if (moved) return;
          if (place.small) keep({ ...place, small: false });
          else setOpen(true);
        }}>
        <Mini state={state} />
      </button>
      {open ? (
        <Dialog title="WHSTO AI" onClose={() => setOpen(false)}>
          <div className="assistant-hello"><Mini state="wave" /><p>{t('mascot.greeting')}</p></div>
          <nav className="assistant-cards" aria-label={t('nav.menu')}>
            {CARDS.map((card) => <Link key={card.href} href={card.href} onClick={() => setOpen(false)}><card.icon size={24} aria-hidden="true" />{t(card.label)}</Link>)}
          </nav>
          <div className="row">
            <Button icon={Minimize2} onClick={() => { keep({ ...place, small: true }); setOpen(false); }}>{t('mascot.minimize')}</Button>
            <Button variant="plain" icon={EyeOff} onClick={() => { setOpen(false); setMascot(false); toast.ok(t('mascot.hidden')); }}>{t('mascot.hide')}</Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
