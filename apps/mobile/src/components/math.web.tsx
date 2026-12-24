import { useUi } from '@/lib/preferences';
import type { HtmlProps } from './math';

export function MathHtml({ html }: HtmlProps) {
  const { p } = useUi();
  return <div style={{ color: p.text, font: '16px/1.7 sans-serif', overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: html }} />;
}
