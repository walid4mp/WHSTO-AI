import type { Locale } from '@whsto/core';

export interface Order {
  /** Our own number for the payment. */
  id: string;
  amount: number;
  currency: string;
  description: string;
  locale: Locale;
  successUrl: string;
  failureUrl: string;
  /** Where the provider reports to. Undefined when it is set in the provider's dashboard. */
  webhookUrl?: string;
}
export interface PaymentState { status: 'pending' | 'paid' | 'failed' | 'canceled'; amount: number; currency: string; live: boolean }

/** Adding a provider: write one of these and choose it in index.ts. Nothing else knows which one is used. */
export interface PaymentProvider {
  readonly id: string;
  /** False with test keys. Then only administrators can pay, to try it out. */
  readonly live: boolean;
  readonly currencies: readonly string[];
  /** Prepares a payment page and says where it is. */
  create(order: Order): Promise<{ ref: string; url: string }>;
  /** Asks the provider itself. Its answer is the only thing that can turn a payment into a plan. */
  fetch(ref: string): Promise<PaymentState>;
  /** The payment a message is about, if the provider really signed it. Null when it is about something else. */
  verify(raw: Buffer, headers: Record<string, string | string[] | undefined>): { valid: boolean; ref: string | null };
}
