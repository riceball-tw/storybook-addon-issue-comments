import { addons } from 'storybook/manager-api';
import { EVENTS } from './events.ts';

/**
 * Storybook can show the stories of other Storybooks, called refs, each in an iframe of its own.
 * All of them talk to the manager over one channel, so messages need an address and a sender.
 */

/** For `emit`: only the iframe of this ref, or the Storybook's own one, gets the message. */
export const addressedTo = (refId?: string) => ({
  options: { target: refId ? `storybook-ref-${refId}` : 'storybook-preview-iframe' },
});

/** Storybook calls the listeners of a channel with the event as `this`. */
interface ChannelEvent {
  refId?: string;
}

/** A listener that ignores messages from the iframes of other Storybooks. */
export function onlyFrom<Payload>(refId: string | undefined, listener: (payload: Payload) => void) {
  return function (this: ChannelEvent | undefined, payload: Payload) {
    if ((this?.refId || undefined) === refId) listener(payload);
  };
}

/** Refs that have this addon as well. In others, nothing would draw the pins. */
export function watchSupportedRefs() {
  const supported = new Set<string>();
  const listeners = new Set<() => void>();
  addons.getChannel().on(EVENTS.READY, function (this: ChannelEvent | undefined) {
    if (!this?.refId || supported.has(this.refId)) return;
    supported.add(this.refId);
    listeners.forEach((listener) => listener());
  });
  return {
    has: (refId: string) => supported.has(refId),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type SupportedRefs = ReturnType<typeof watchSupportedRefs>;
