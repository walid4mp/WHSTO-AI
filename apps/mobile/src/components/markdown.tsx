import katex from 'katex';
import { lexer, Marked, type Token, type Tokens } from 'marked';
import { Fragment, memo, useMemo, type ReactNode } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { normalizeMath, radius } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { Copy } from './icons';
import { MathHtml } from './math';
import { fontFor, IconBtn, Txt, useCopy, type Weight } from './ui';

const MATH = /\$\$([\s\S]+?)\$\$|\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g;
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Raw HTML and links from an answer are shown as text inside the formula view, never as markup. */
const html = new Marked({
  renderer: {
    html: ({ text }) => escape(text),
    link({ tokens }) { return this.parser.parseInline(tokens); },
    image: ({ text }) => escape(text),
  },
});
function mathHtml(raw: string): string {
  // Formulas are set aside so Markdown does not read their underscores and asterisks.
  const formulas: string[] = [];
  const text = raw.replace(MATH, (_, block: string | undefined, inline: string | undefined) => {
    formulas.push(katex.renderToString((block ?? inline)!, { output: 'mathml', displayMode: block !== undefined, throwOnError: false, trust: false }));
    return `\uE000${formulas.length - 1}\uE001`;
  });
  return (html.parse(text, { async: false })).replace(/\uE000(\d+)\uE001/g, (_, i: string) => formulas[Number(i)] ?? '');
}
const open = (href: string) => { if (/^(https?|mailto):/i.test(href)) void Linking.openURL(href); };
/** marked escapes a few characters in text tokens. */
const plain = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n]!);

function Inline({ tokens, weight = 400 }: { tokens: Token[] | undefined; weight?: Weight }): ReactNode {
  const { p } = useUi();
  return tokens?.map((token, i) => {
    switch (token.type) {
      case 'strong': return <Inline key={i} tokens={token.tokens} weight={600} />;
      case 'em': return <Text key={i} style={{ fontStyle: 'italic' }}><Inline tokens={token.tokens} weight={weight} /></Text>;
      case 'del': return <Text key={i} style={{ textDecorationLine: 'line-through' }}><Inline tokens={token.tokens} weight={weight} /></Text>;
      case 'codespan': return <Text key={i} style={{ fontFamily: 'IBMPlexMono_400Regular', fontSize: 14.5, backgroundColor: p.raised }}>{plain((token as Tokens.Codespan).text)}</Text>;
      case 'link': return <Text key={i} accessibilityRole="link" onPress={() => open((token as Tokens.Link).href)} style={{ color: p.blue, textDecorationLine: 'underline' }}><Inline tokens={token.tokens} weight={weight} /></Text>;
      // Remote images could leak what is in the chat through their address, so they stay links.
      case 'image': return <Text key={i} accessibilityRole="link" onPress={() => open((token as Tokens.Image).href)} style={{ color: p.blue }}>{(token as Tokens.Image).text || (token as Tokens.Image).href}</Text>;
      case 'br': return '\n';
      default: {
        if ('tokens' in token && token.tokens) return <Inline key={i} tokens={token.tokens} weight={weight} />;
        const text = plain('text' in token ? String(token.text) : token.raw);
        return <Text key={i} style={{ fontFamily: fontFor(text, weight) }}>{text}</Text>;
      }
    }
  });
}

const Block = memo(function Block({ token }: { token: Token }): ReactNode {
  const { p, t } = useUi();
  const copy = useCopy();
  if (token.type !== 'code' && new RegExp(MATH.source).test(token.raw)) return <MathHtml html={mathHtml(token.raw)} />;
  switch (token.type) {
    case 'space': return null;
    case 'heading': return <Txt accessibilityRole="header" w={600} style={{ fontSize: Math.max(17, 23 - (token as Tokens.Heading).depth * 2), marginTop: 6 }}><Inline tokens={token.tokens} weight={600} /></Txt>;
    case 'code': {
      const { lang, text } = token as Tokens.Code;
      return (
        <View style={{ borderRadius: radius.md, backgroundColor: p.surface, direction: 'ltr' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 4 }}>
            <Txt v="caption" c="muted">{lang ?? ''}</Txt><IconBtn label={t('common.copy')} icon={Copy} size={16} onPress={() => copy(text)} />
          </View>
          <ScrollView horizontal contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}><Text selectable style={{ color: p.text, fontFamily: 'IBMPlexMono_400Regular', fontSize: 14, lineHeight: 22 }}>{text}</Text></ScrollView>
        </View>
      );
    }
    case 'blockquote': return <View style={{ borderStartWidth: 3, borderColor: p.line, paddingStart: 14, gap: 8 }}><Blocks tokens={(token as Tokens.Blockquote).tokens} /></View>;
    case 'hr': return <View style={{ height: 1, backgroundColor: p.line, marginVertical: 6 }} />;
    case 'list': {
      const { items, ordered, start } = token as Tokens.List;
      return (
        <View style={{ gap: 6 }}>
          {items.map((item, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <Txt c="muted" style={{ minWidth: 18 }}>{item.task ? (item.checked ? '☑' : '☐') : ordered ? `${Number(start || 1) + i}.` : '•'}</Txt>
              <View style={{ flex: 1, gap: 6 }}><Blocks tokens={item.tokens} /></View>
            </View>
          ))}
        </View>
      );
    }
    case 'table': {
      const { header, rows } = token as Tokens.Table;
      const widths = header.map((h, c) => Math.min(240, Math.max(84, 26 + 8.5 * Math.max(h.text.length, ...rows.map((r) => r[c]?.text.length ?? 0)))));
      return (
        <ScrollView horizontal>
          <View>
            {[header, ...rows].map((row, r) => (
              <View key={r} style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: p.line }}>
                {row.map((cell, c) => <Txt key={c} style={{ width: widths[c], padding: 9, fontSize: 15 }}><Inline tokens={cell.tokens} weight={r ? 400 : 600} /></Txt>)}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    }
    default: return <Txt selectable style={{ lineHeight: 27 }}><Inline tokens={'tokens' in token && token.tokens ? token.tokens : [token]} /></Txt>;
  }
}, (a, b) => a.token.raw === b.token.raw && a.token.type === b.token.type);

const Blocks = ({ tokens }: { tokens: Token[] }) => tokens.map((token, i) => <Fragment key={i}><Block token={token} /></Fragment>);

/** Only the block being written re-renders while an answer streams in. */
export function Markdown({ text }: { text: string }) {
  const tokens = useMemo(() => lexer(normalizeMath(text)), [text]);
  return <View style={{ gap: 12 }}><Blocks tokens={tokens} /></View>;
}
