// Storybook compiles manager files with classic JSX, which needs React in scope.
import React from 'react';
import { AddonPanel } from 'storybook/internal/components';
import { addons, types } from 'storybook/manager-api';
import { CommentPanel, CommentPanelTitle } from './CommentPanel.tsx';
import { PinTool } from './PinTool.tsx';
import { watchSupportedRefs } from './composition.ts';
import './settings.ts';
import { createThreadStores } from './threadStore.ts';

const ADDON_ID = 'issue-comments';
const PANEL_ID = `${ADDON_ID}/panel`;

addons.register(ADDON_ID, () => {
  const settings = window.ISSUE_COMMENTS ?? {};
  const { tracker } = settings;
  const stores = createThreadStores(settings);
  const supportedRefs = watchSupportedRefs();

  addons.add(`${ADDON_ID}/tool`, {
    type: types.TOOL,
    title: 'Comment pins',
    match: ({ viewMode, tabId }: { viewMode?: string; tabId?: string }) =>
      viewMode === 'story' && !tabId,
    render: () => (
      <PinTool
        addonId={ADDON_ID}
        panelId={PANEL_ID}
        stores={stores}
        supportedRefs={supportedRefs}
      />
    ),
  });
  addons.add(PANEL_ID, {
    type: types.PANEL,
    title: () => <CommentPanelTitle stores={stores} />,
    render: ({ active }) => (
      <AddonPanel active={active ?? false}>
        <CommentPanel tracker={tracker} stores={stores} />
      </AddonPanel>
    ),
  });
});
