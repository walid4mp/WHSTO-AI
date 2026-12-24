'use client';
import 'katex/dist/katex.min.css';
import { Copy } from 'lucide-react';
import { memo, useRef, type ComponentProps, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { normalizeMath } from '@whsto/core';
import { useT } from '@/lib/preferences';
import { IconButton, useCopy } from './ui';

function CodeBlock({ children }: { children?: ReactNode }) {
  const t = useT();
  const copy = useCopy();
  const ref = useRef<HTMLPreElement>(null);
  const className = (children as { props?: { className?: string } } | undefined)?.props?.className ?? '';
  return (
    <div className="code">
      <header>
        <span>{/language-([\w+#-]+)/.exec(className)?.[1] ?? ''}</span>
        <IconButton label={t('common.copy')} icon={Copy} size={16} onClick={() => copy(ref.current?.textContent ?? '')} />
      </header>
      <pre ref={ref} tabIndex={0}>{children}</pre>
    </div>
  );
}

const components: Components = {
  pre: CodeBlock,
  table: (props: ComponentProps<'table'>) => <div className="table-scroll" tabIndex={0}><table>{props.children}</table></div>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>,
  // Remote images could leak what is in the chat through their address, so they stay links.
  img: ({ src, alt }) => (typeof src === 'string' ? <a href={src} target="_blank" rel="noopener noreferrer nofollow">{alt || src}</a> : null),
};
const remark = [remarkGfm, remarkMath];
const rehype: ComponentProps<typeof ReactMarkdown>['rehypePlugins'] = [[rehypeKatex, { throwOnError: false }], [rehypeHighlight, { detect: false }]];

export default memo(function Markdown({ text }: { text: string }) {
  return <div className="prose"><ReactMarkdown remarkPlugins={remark} rehypePlugins={rehype} components={components}>{normalizeMath(text)}</ReactMarkdown></div>;
});
