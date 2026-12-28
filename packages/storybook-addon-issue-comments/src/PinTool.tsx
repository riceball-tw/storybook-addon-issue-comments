import {
  CloseIcon,
  CommentAddIcon,
  EyeCloseIcon,
  EyeIcon,
  LinkBrokenIcon,
  LinkIcon,
} from '@storybook/icons';
// Storybook compiles manager files with classic JSX, which needs React in scope.
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Button, ToggleButton } from 'storybook/internal/components';
import { useChannel, useStorybookApi } from 'storybook/manager-api';
import { type SupportedRefs, addressedTo, onlyFrom } from './composition.ts';
import {
  type CanvasPin,
  DRAFT_ID,
  EVENTS,
  type PlacedPayload,
  type SelectedPayload,
  type StatusPayload,
  type SyncPayload,
} from './events.ts';
import type { ThreadStores } from './threadStore.ts';
import { countReplies } from './threads.ts';
import { useCopy } from './useCopy.ts';
import { useSelectedPin, useThreads } from './usePins.ts';

const SHORTCUT = ['alt', 'C'];

interface PinToolProps {
  addonId: string;
  panelId: string;
  stores: ThreadStores;
  supportedRefs: SupportedRefs;
}

export function PinTool({ addonId, panelId, stores, supportedRefs }: PinToolProps) {
  const api = useStorybookApi();
  const { refId, anchor, token, isStale, link, select, place, clear } = useSelectedPin(
    stores.settings,
  );
  const { threads } = useThreads(stores);
  const isSupported = useSyncExternalStore(
    supportedRefs.subscribe,
    () => !refId || supportedRefs.has(refId),
  );
  const [commenting, setCommenting] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [detached, setDetached] = useState<string[]>([]);

  const pins = useMemo(() => {
    const visible: CanvasPin[] = threads
      .filter((thread) => !hidden || thread.token === token)
      .map((thread) => ({
        id: thread.id,
        description:
          `Comment ${thread.id}: ${thread.comment}` +
          (thread.replies > 0 ? `, ${countReplies(thread.replies)}` : ''),
        anchor: thread.anchor,
        selected: thread.token === token,
        replies: thread.replies,
      }));
    if (anchor && !visible.some((pin) => pin.selected)) {
      visible.push({ id: DRAFT_ID, description: 'New comment', anchor, selected: true, replies: 0 });
    }
    return visible;
  }, [threads, hidden, token, anchor]);

  const openPanel = () => {
    api.setSelectedPanel(panelId);
    api.togglePanel(true);
  };

  const emit = useChannel(
    {
      [EVENTS.READY]: onlyFrom(refId, () => sync({ commenting, pins })),
      [EVENTS.PLACED]: onlyFrom(refId, (placement: PlacedPayload) => {
        setCommenting(false);
        place(placement);
        openPanel();
      }),
      [EVENTS.SELECTED]: onlyFrom(refId, ({ id }: SelectedPayload) => {
        const thread = threads.find((candidate) => candidate.id === id);
        if (thread) select(thread.token);
        openPanel();
      }),
      [EVENTS.CANCELLED]: onlyFrom(refId, () => setCommenting(false)),
      [EVENTS.STATUS]: onlyFrom(refId, (status: StatusPayload) => setDetached(status.detached)),
    },
    [api, refId, select, place, commenting, pins, threads],
  );

  const sync = useCallback(
    (state: SyncPayload) => emit(EVENTS.SYNC, { ...state, ...addressedTo(refId) }),
    [emit, refId],
  );

  useEffect(() => sync({ commenting, pins }), [sync, commenting, pins]);

  // Leaving the canvas (e.g. for a docs page) unmounts the tool. The iframe of a composed Storybook
  // also stays around when another one is shown.
  useEffect(() => () => sync({ commenting: false, pins: [] }), [sync]);

  // Storybook keeps custom params when switching stories; a pin only belongs to one.
  useEffect(() => {
    if (isStale) clear();
  }, [isStale, clear]);

  useEffect(() => {
    api.setAddonShortcut(addonId, {
      label: 'Add comment pin',
      defaultShortcut: SHORTCUT,
      actionName: 'toggleCommenting',
      showInMenu: false,
      action: () => setCommenting((current) => !current),
    });
  }, [api, addonId]);

  useEffect(() => {
    if (!commenting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCommenting(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [commenting]);

  if (!isSupported) return null;

  return (
    <>
      <ToggleButton
        padding="small"
        variant="ghost"
        pressed={commenting}
        ariaLabel="Add comment pin"
        tooltip="Click to drop a pin, drag to mark a section"
        shortcut={SHORTCUT}
        onClick={() => setCommenting((current) => !current)}
      >
        <CommentAddIcon />
      </ToggleButton>
      {threads.length > 0 && (
        <ToggleButton
          padding="small"
          variant="ghost"
          pressed={hidden}
          ariaLabel="Hide comment pins"
          onClick={() => setHidden((current) => !current)}
        >
          {hidden ? <EyeCloseIcon /> : <EyeIcon />}
        </ToggleButton>
      )}
      {link && (
        <>
          <CopyPinLink key={link} href={link} />
          <Button padding="small" variant="ghost" ariaLabel="Clear selected pin" onClick={clear}>
            <CloseIcon />
          </Button>
          {pins.some((pin) => pin.selected && detached.includes(pin.id)) && (
            <span
              role="status"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
            >
              <LinkBrokenIcon /> Pinned element not found
            </span>
          )}
        </>
      )}
    </>
  );
}

function CopyPinLink({ href }: { href: string }) {
  const { copied, copy } = useCopy(href);
  return (
    <Button padding="small" variant="ghost" ariaLabel={false} onClick={copy}>
      <LinkIcon /> {copied ? 'Copied' : 'Copy pin link'}
    </Button>
  );
}
