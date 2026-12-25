import type { Config } from '../config.ts';
import { createChargily } from './chargily.ts';
import type { PaymentProvider } from './types.ts';

/** The provider that has keys on this server, or none. */
export const createPayments = (config: Config): PaymentProvider | null => (config.CHARGILY_SECRET_KEY ? createChargily(config.CHARGILY_SECRET_KEY) : null);
