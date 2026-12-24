import type { SendInput } from '@whsto/core/react';

/** Carries a message from another screen into a new chat. `send: false` opens it in the composer instead. */
interface PendingChat extends SendInput { send: boolean }
let pending: PendingChat | null = null;
export const setPendingChat = (input: PendingChat | null) => { pending = input; };
export const peekPendingChat = () => pending;
