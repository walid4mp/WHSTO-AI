import { createContext, useContext, useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, View, type PressableProps, type ViewProps } from 'react-native';

type Native = ComponentRef<typeof View>;
/** True inside the screen on top; screens below it stay mounted but cannot be touched. */
const Focused = createContext(false);
export const FocusedScreen = Focused.Provider;

/** Every control on the current screen, so the small assistant can stay clear of them. */
const controls = new Set<Native>();
const watchers = new Set<(moving: boolean) => void>();
const tell = (moving: boolean) => watchers.forEach((w) => w(moving));
/** Called with true when the screen starts to scroll, and with false when controls may have a new place. */
export const onControlsMoved = (watcher: (moving: boolean) => void) => {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
};
export const scrolling = {
  onScrollBeginDrag: () => tell(true), onScrollEndDrag: () => tell(false), onMomentumScrollEnd: () => tell(false),
  // Text that wraps differently once its font is there moves everything below it.
  onContentSizeChange: () => tell(false),
};
export interface Box { left: number; top: number; right: number; bottom: number }
export const measureControls = () => Promise.all([...controls].map((view) => new Promise<Box>((done) => {
  // A view that is gone by now never answers.
  const late = setTimeout(() => done({ left: 0, top: 0, right: 0, bottom: 0 }), 200);
  view.measureInWindow((x, y, width, height) => {
    clearTimeout(late);
    done({ left: x, top: y, right: x + width, bottom: y + height });
  });
})));

function useControl() {
  const ref = useRef<Native>(null);
  const focused = useContext(Focused);
  useEffect(() => {
    const view = ref.current;
    if (!focused || !view) return;
    controls.add(view);
    tell(false);
    return () => {
      controls.delete(view);
      tell(false);
    };
  }, [focused]);
  return ref;
}
const settled = () => tell(false);
export const Tap = (props: PressableProps) => <Pressable onLayout={settled} {...props} ref={useControl()} />;
/** A group, such as a field with its label, that nothing may cover. */
export const Solid = (props: ViewProps) => <View onLayout={settled} {...props} ref={useControl()} />;
