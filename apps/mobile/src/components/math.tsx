import { useState } from 'react';
import { WebView } from 'react-native-webview';
import { useUi } from '@/lib/preferences';

export interface HtmlProps { html: string }
/** Formulas are the one thing native text cannot draw. The page has no scripts, network or links of its own. */
export function MathHtml({ html }: HtmlProps) {
  const { p, rtl } = useUi();
  const [height, setHeight] = useState(44);
  const page = `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>
body{margin:0;padding:2px 0;background:transparent;color:${p.text};font:16px/1.7 system-ui,sans-serif;overflow-wrap:anywhere}p{margin:0;unicode-bidi:plaintext}math{font-size:1.15em}math[display=block]{overflow-x:auto;padding:6px 0}table{border-collapse:collapse}td,th{padding:8px 12px;border-bottom:1px solid ${p.line};text-align:start}ul,ol{margin:0;padding-inline-start:1.4em}</style></head><body><div id="r">${html}</div></body></html>`;
  return (
    <WebView
      originWhitelist={['about:blank']} source={{ html: page }} style={{ height, backgroundColor: 'transparent' }} scrollEnabled={false}
      injectedJavaScript="(()=>{const e=document.getElementById('r');const s=()=>ReactNativeWebView.postMessage(String(Math.ceil(e.getBoundingClientRect().height+8)));new ResizeObserver(s).observe(e);s()})();true"
      onMessage={(e) => setHeight(Math.min(4000, Number(e.nativeEvent.data) || 44))}
    />
  );
}
