import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import type { Upload } from '@whsto/core/react';

export interface Picked { name: string; preview: string | null; upload: Upload }
const MAX_EDGE = 2048;

/** Reads a local file only when it is sent, so picking several large files stays light. */
export async function toUpload(uri: string, name: string, type: string): Promise<Upload> {
  if (Platform.OS === 'web') return new globalThis.File([await (await fetch(uri)).blob()], name, { type });
  return { name, type, bytes: async () => new File(uri).bytes() };
}

/** Shrinks and re-encodes photos: smaller uploads, no HEIC, no location data. */
async function prepare(asset: { uri: string; width: number; height: number }, name: string): Promise<Picked> {
  const edge = Math.max(asset.width, asset.height);
  const context = ImageManipulator.manipulate(asset.uri);
  if (edge > MAX_EDGE) context.resize(asset.width >= asset.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  const image = await context.renderAsync();
  const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  const file = `${name.replace(/\.\w+$/, '') || 'photo'}.jpg`;
  return { name: file, preview: uri, upload: await toUpload(uri, file, 'image/jpeg') };
}

export async function pickImages(limit = 8): Promise<Picked[]> {
  // The system picker needs no permission: the app sees only what is chosen.
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: limit > 1, selectionLimit: limit });
  if (result.canceled) return [];
  return Promise.all(result.assets.slice(0, limit).map((a, i) => prepare(a, a.fileName ?? `photo-${i + 1}`)));
}
/** Resolves to null when the camera is not allowed. */
export async function takePhoto(): Promise<Picked[] | null> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) return null;
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
  return result.canceled ? [] : [await prepare(result.assets[0]!, 'photo')];
}

const DOCUMENTS = [
  'application/pdf', 'text/plain', 'text/csv', 'text/comma-separated-values', 'text/markdown', 'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  // Source code: phones name these types differently, and the server looks at the content anyway.
  'text/*', 'application/json', 'application/xml', 'application/javascript', 'application/sql', 'application/x-sh', 'application/octet-stream',
];
export async function pickFiles(type: string | string[] = DOCUMENTS, multiple = true): Promise<Picked[]> {
  const result = await DocumentPicker.getDocumentAsync({ type, multiple, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return Promise.all(result.assets.map(async (a) => {
    const mime = a.mimeType ?? 'application/octet-stream';
    return { name: a.name, preview: mime.startsWith('image/') ? a.uri : null, upload: await toUpload(a.uri, a.name, mime) };
  }));
}
