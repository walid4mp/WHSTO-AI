import type { SendInput } from '@whsto/core/react';

const MAX_EDGE = 2048;

/** Shrinks photos before upload. Re-encoding also drops location data. */
export async function prepareFile(file: File): Promise<File> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_000_000 && file.type !== 'image/jpeg') return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const type = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, `.${blob.type.split('/')[1]}`), { type: blob.type });
  } catch {
    // The server decides whether an unreadable image is acceptable.
    return file;
  }
}

/**
 * Carries a message from another page into the chat page. `send: false` opens it in the composer
 * instead, for shortcuts where the user still has a question to write.
 */
interface PendingChat extends SendInput { send: boolean }
let pending: PendingChat | null = null;
export const setPendingChat = (input: PendingChat | null) => { pending = input; };
/** Reading must not consume: React may render a page more than once before showing it. */
export const peekPendingChat = () => pending;

export function saveBlob(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
