import { useMemo, useSyncExternalStore } from 'react';
import { useStorybookApi, useStorybookState } from 'storybook/manager-api';
import {
  type Placement,
  type StorybookIdentity,
  decodeAnchor,
  encodeAnchor,
  isFromStorybook,
} from './anchor.ts';
import type { ThreadStores } from './threadStore.ts';

const PIN_PARAM = 'pin';

/** The story on display, which may come from a composed Storybook (ref). */
function useStory({ storybookId: ownId, defaultStorybookId }: StorybookIdentity) {
  // Storybook leaves the ref out of the story id, so pins fit the story in either Storybook.
  const { storyId, refId } = useStorybookState();
  return useMemo(() => {
    const identity = { storybookId: refId ?? ownId, defaultStorybookId };
    return { storyId, refId, identity };
  }, [storyId, refId, ownId, defaultStorybookId]);
}

/** The URL is the source of truth for the selected pin, so every pin is a shareable link. */
export function useSelectedPin(settings: StorybookIdentity) {
  const api = useStorybookApi();
  const { customQueryParams } = useStorybookState();
  const { storyId, refId, identity } = useStory(settings);
  const token: string | undefined = customQueryParams?.[PIN_PARAM];

  return useMemo(() => {
    const linked = decodeAnchor(token);
    const anchor =
      linked?.storyId === storyId && isFromStorybook(linked, identity) ? linked : null;
    const { storybookId } = identity;
    const select = (pin: string) => api.applyQueryParams({ [PIN_PARAM]: pin });
    return {
      refId,
      /** Unlike the story id, unique across composed Storybooks. */
      storyKey: `${refId ?? ''}/${storyId}`,
      anchor,
      token: anchor && token ? token : null,
      /** The URL holds a pin that is malformed or belongs to another story. */
      isStale: Boolean(token && storyId && !anchor),
      link: anchor
        ? api.getStoryHrefs(storyId, {
            base: 'origin',
            refId,
            queryParams: { [PIN_PARAM]: token },
          }).managerHref
        : null,
      select,
      place: (placement: Placement) =>
        select(encodeAnchor({ ...placement, storyId, ...(storybookId && { storybookId }) })),
      clear: () => api.applyQueryParams({ [PIN_PARAM]: null }, { replace: true }),
    };
    // The link also carries args and globals, which are part of the custom params.
  }, [api, storyId, refId, identity, token, customQueryParams]);
}

/** The comments on the current story, and the store they come from. */
export function useThreads(stores: ThreadStores) {
  const api = useStorybookApi();
  const { storyId, refId, identity } = useStory(stores.settings);
  const store = stores.get(refId ? api.getRefs()[refId]?.url : undefined);
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const threads = useMemo(
    () =>
      state.threads.filter(
        ({ anchor }) => anchor.storyId === storyId && isFromStorybook(anchor, identity),
      ),
    [state.threads, storyId, identity],
  );
  return { ...state, store, threads };
}
