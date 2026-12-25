import type { Period, Voice } from '@whsto/core';
import type { Line } from '../media/audio.ts';

export type Part =
  | { type: 'text'; text: string }
  | { type: 'image'; mime: string; data: Buffer }
  | { type: 'pdf'; name: string; data: Buffer };
export interface ChatMessage { role: 'user' | 'assistant'; parts: Part[] }

export interface ToolSpec { name: string; description: string; schema: Record<string, unknown> }

export interface TextRequest {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  effort?: 'low' | 'medium' | 'high';
  tools?: ToolSpec[];
  /** Runs a tool and returns the text the model sees. Must not throw for bad input. */
  onTool?: (name: string, input: unknown) => Promise<string>;
  /** Constrains the answer to JSON matching this schema. */
  jsonSchema?: Record<string, unknown>;
  signal: AbortSignal;
}
export type TextEvent = { type: 'text'; text: string } | { type: 'tool'; name: string };

export interface TokenUsage { input: number; output: number; cached: number }
export interface SearchHit { title: string; url: string; snippet: string; published_at: string | null }
/** `notes` holds findings from providers whose raw page text is not readable. */
export interface SearchResult { hits: SearchHit[]; notes?: string }

export interface ImageCall {
  prompt: string;
  /** Pictures to change. Empty when starting from words alone. */
  images: Buffer[];
  width: number;
  height: number;
  transparent: boolean;
}

export interface VideoCall {
  prompt: string;
  /** The first frame, when a picture is brought to life. */
  image: Buffer | null;
  ratio: '9:16' | '16:9';
  seconds: number;
}

export interface ListedModel {
  model: string;
  display_name?: string | undefined;
  vision?: boolean;
  context_tokens?: number | undefined;
  max_output_tokens?: number | undefined;
  /** US dollars per million tokens, when the list has prices. */
  input_usd?: number;
  output_usd?: number;
}

/**
 * One adapter per provider; implement only the methods it supports.
 * Adapters throw AiError for known failures and let `usage` accumulate as they go,
 * so tokens are recorded even when a request is stopped half-way.
 */
export interface ProviderAdapter {
  readonly id: string;
  /** Reads PDF pages directly, including scans. */
  readonly nativePdf?: boolean;
  /** Longest wait for the first output while another model is available, in milliseconds. */
  readonly patience?: number;
  /** Its picture models understand English best, so other languages are translated first. */
  readonly englishOnly?: boolean;
  /** Its picture models can leave the background out. */
  readonly transparent?: boolean;
  streamText?(model: string, request: TextRequest, usage: TokenUsage): AsyncGenerator<TextEvent>;
  transcribe?(model: string, audio: { data: Buffer; name: string; mime: string }, signal: AbortSignal): Promise<string>;
  /** Transcribes with the time of each line, for the models that can. */
  timed?(model: string): boolean;
  transcribeTimed?(model: string, audio: { data: Buffer; name: string; mime: string }, signal: AbortSignal): Promise<Line[]>;
  speak?(model: string, text: string, voice: Voice, usage: TokenUsage, signal: AbortSignal): Promise<{ data: Buffer; mime: string }>;
  embed?(model: string, texts: string[], usage: TokenUsage, signal: AbortSignal): Promise<number[][]>;
  /** Text models the provider offers now, from its own list. */
  listModels?(signal: AbortSignal): Promise<ListedModel[]>;
  image?(model: string, call: ImageCall, usage: TokenUsage, signal: AbortSignal): Promise<Buffer>;
  /** Waits until the film is ready, which takes minutes. */
  video?(model: string, call: VideoCall, usage: TokenUsage, signal: AbortSignal): Promise<Buffer>;
  search?(model: string, query: string, usage: TokenUsage, signal: AbortSignal, period?: Period): Promise<SearchResult>;
}

export type Capability = 'text' | 'stt' | 'tts' | 'embeddings' | 'search' | 'image' | 'video';
export interface Route {
  provider: string;
  model: string;
  capability: Capability;
  tier: 'smart' | 'fast';
  vision: boolean;
  priority: number;
  inputUsd: number;
  outputUsd: number;
  cachedUsd: number;
  unitUsd: number;
  /** The lowest plan that may use it. */
  minRank: number;
  /** A request that starts on a free model never moves to a paid one. */
  billing: 'free' | 'paid';
  strengths: string[];
}

/** `ai_quota`: the service's own free allowance for the day is used up, for everybody. */
export type AiErrorCode = 'ai_failed' | 'ai_refused' | 'ai_quota';
export class AiError extends Error {
  readonly code: AiErrorCode;
  constructor(code: AiErrorCode, message: string = code) {
    super(message);
    this.code = code;
  }
}
