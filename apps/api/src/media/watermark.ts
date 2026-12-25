import sharp from 'sharp';
import { DEFAULT_LOOK, type MarkLook } from '@whsto/core';

// Rendering is bursty and the server is small: one thread and no cache keep memory low.
sharp.concurrency(1);
sharp.cache(false);
/** Refuses pictures that would need too much memory to open. */
export const OPEN = { limitInputPixels: 50_000_000 } as const;

const WIDTH = 262;
const HEIGHT = 56;
/** "WHSTO AI" in Poppins Bold (SIL Open Font License), as outlines: the server has no fonts. */
const WORD = 'M41.1 -28.1 33.8 0H25.5L21 -18.5L16.4 0H8.1L1 -28.1H8.3L12.4 -7.6L17.4 -28.1H24.9L29.7 -7.6L33.8 -28.1ZM68.9 -28.1V0H62V-11.6H51.4V0H44.6V-28.1H51.4V-17.1H62V-28.1ZM73 -8.4H80.3Q80.4 -6.8 81.4 -6Q82.3 -5.2 83.8 -5.2Q85.3 -5.2 86.2 -5.9Q87 -6.6 87 -7.8Q87 -8.9 86.3 -9.6Q85.6 -10.2 84.6 -10.7Q83.6 -11.1 81.7 -11.7Q79 -12.5 77.3 -13.4Q75.6 -14.2 74.3 -15.8Q73.1 -17.5 73.1 -20.1Q73.1 -24 75.9 -26.3Q78.8 -28.5 83.3 -28.5Q88 -28.5 90.8 -26.3Q93.6 -24 93.8 -20.1H86.4Q86.4 -21.4 85.4 -22.2Q84.5 -23 83.1 -23Q81.8 -23 81.1 -22.3Q80.3 -21.7 80.3 -20.4Q80.3 -19.1 81.6 -18.3Q82.9 -17.6 85.6 -16.7Q88.3 -15.8 90 -14.9Q91.7 -14.1 93 -12.5Q94.2 -10.9 94.2 -8.4Q94.2 -6 93 -4Q91.8 -2 89.4 -0.9Q87.1 0.3 84 0.3Q80.9 0.3 78.4 -0.7Q76 -1.7 74.5 -3.7Q73.1 -5.6 73 -8.4ZM118.6 -28.1V-22.6H111.2V0H104.3V-22.6H96.9V-28.1ZM120.9 -14.1Q120.9 -18.2 122.8 -21.5Q124.8 -24.8 128.1 -26.6Q131.4 -28.5 135.3 -28.5Q139.3 -28.5 142.6 -26.6Q145.9 -24.8 147.8 -21.5Q149.7 -18.2 149.7 -14.1Q149.7 -10 147.8 -6.7Q145.8 -3.4 142.6 -1.6Q139.3 0.3 135.3 0.3Q131.4 0.3 128.1 -1.6Q124.8 -3.4 122.8 -6.7Q120.9 -10 120.9 -14.1ZM142.7 -14.1Q142.7 -17.8 140.7 -20.1Q138.7 -22.3 135.3 -22.3Q131.9 -22.3 129.9 -20.1Q127.9 -17.9 127.9 -14.1Q127.9 -10.4 129.9 -8.2Q131.9 -6 135.3 -6Q138.7 -6 140.7 -8.2Q142.7 -10.4 142.7 -14.1ZM179.4 -5H169L167.3 0H160.1L170.3 -28.1H178.2L188.4 0H181.1ZM177.7 -10.2 174.2 -20.5 170.8 -10.2ZM198.3 -28.1V0H191.4V-28.1Z';
const SHAPES = `<g transform="translate(4 4) scale(.75)"><path d="M8 18 Q19 66 32 32 Q45 66 56 18" fill="none" stroke-width="8" stroke-linecap="round"/><circle cx="32" cy="13" r="5.5" stroke="none"/></g><path transform="translate(56 42)" d="${WORD}" stroke="none"/>`;

/** The mark for a picture or video of this size: readable, but never more than a third of the width. */
export function markSize(width: number, height: number, look: MarkLook = DEFAULT_LOOK) {
  const w = Math.max(24, Math.round(Math.min(width / 3, Math.max(Math.min(width, height) * 0.24, 72) * look.size)));
  const h = Math.max(6, Math.round((w * HEIGHT) / WIDTH));
  const margin = Math.round(Math.min(width, height) * 0.025);
  return {
    width: w, height: h, margin,
    left: Math.max(0, look.corner.endsWith('left') ? margin : width - w - margin), top: Math.max(0, look.corner.startsWith('top') ? margin : height - h - margin),
  };
}
/** White with a dark edge, so it shows on any background. */
export function markSvg(width: number, height: number, { opacity }: MarkLook = DEFAULT_LOOK) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
<g fill="#0a0b1e" stroke="#0a0b1e" opacity=".55" transform="translate(1.6 1.8)">${SHAPES}</g>
<g fill="#fff" stroke="#fff" opacity="${opacity}">${SHAPES}</g></svg>`);
}

/** Says inside the file what made it, in the field other programs read. */
const xmp = (ai: boolean) => `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmp:CreatorTool="WHSTO AI"${ai ? ' Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"' : ''}/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

export interface Exported { data: Buffer; mime: 'image/jpeg' | 'image/png'; ext: 'jpg' | 'png'; width: number; height: number }

/** The only way a picture leaves the server: with the mark drawn into its pixels. There is no switch. */
export async function exportImage(original: Buffer, { ai, look }: { ai: boolean; look?: MarkLook }): Promise<Exported> {
  const { data: raw, info } = await sharp(original, OPEN).rotate().toColourspace('srgb').png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const mark = markSize(width, height, look);
  const see = info.channels === 4 && !(await sharp(raw).stats()).isOpaque;
  const marked = sharp(raw).composite([{
    input: markSvg(mark.width, mark.height, look), left: mark.left, top: mark.top,
  }]).withXmp(xmp(ai));
  const data = see ? await marked.png({ compressionLevel: 8 }).toBuffer() : await marked.flatten({ background: '#fff' }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  return { data, mime: see ? 'image/png' : 'image/jpeg', ext: see ? 'png' : 'jpg', width, height };
}
