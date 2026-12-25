/** What the Code page can ask for. */
export const CODE_TASKS = ['explain', 'generate', 'debug', 'review', 'improve'] as const;
export type CodeTask = (typeof CODE_TASKS)[number];
export const MAX_CODE = 28_000;

/** The chat message for a task. An address stays outside the code block, so it is read as an address. */
export function codeMessage(prompt: string, code: string, notes: string): string {
  const text = code.trim();
  const isLink = /^https?:\/\/\S+$/.test(text);
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return [prompt, notes.trim(), !text ? '' : isLink ? text : `${fence}\n${text}\n${fence}`].filter(Boolean).join('\n\n');
}
