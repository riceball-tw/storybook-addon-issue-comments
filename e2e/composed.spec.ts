import type { Page } from '@playwright/test';
import {
  decodeAnchor,
  isFromStorybook,
} from '../packages/storybook-addon-issue-comments/src/anchor.ts';
import type { Settings } from '../packages/storybook-addon-issue-comments/src/settings.ts';
import { fetchTasks } from '../packages/storybook-addon-issue-comments/src/tasks.ts';
import { CARD, Canvas, TALL, boxOf, expect, pinOn, test } from './canvas';
import { GITLAB, pinIssue, useTracker } from './tracker';

const SAVE = '[data-comment-id="save"]';
const PINS = { vue: pinOn(SAVE, { storybookId: 'vue' }), react: pinOn(SAVE, { storybookId: 'react' }) };
const OLD_PIN = pinOn('h2');

const set = (page: Page, settings: Settings) =>
  page.addInitScript((value) => {
    Object.assign(window.ISSUE_COMMENTS!, value);
  }, settings);

const openStory = async (page: Page, ref: 'vue' | 'react', pin?: string) => {
  const canvas = new Canvas(page, ref);
  await canvas.goto(`hub/?path=/story/${ref}_${CARD}${pin ? `&pin=${pin}` : ''}`);
  return canvas;
};

/** Only the component of the current story is unfolded in the sidebar. */
async function selectCard(page: Page, ref: string) {
  const story = page.locator(`[data-ref-id="${ref}"][data-item-id="${CARD}"]`);
  if (!(await story.isVisible())) await page.locator(`[data-ref-id="${ref}"][data-item-id="fixture"]`).click();
  await story.click();
}

const thread = (id: string, token: string) => ({
  id,
  comment: `Comment ${id}`,
  author: 'alice',
  createdAt: '2026-12-25T10:00:00Z',
  replies: 0,
  url: `https://gitlab.test/${id}`,
  token,
  anchor: decodeAnchor(token),
  args: null,
});

/** Each Storybook publishes all comments of the repository. */
const useSavedComments = async (page: Page, ref: string, tokens: string[]) => {
  const threads = tokens.map((token, index) => thread(String(index + 1), token));
  await page.route(`**/repo/${ref}/issue-comments/threads.json`, (route) =>
    route.fulfill({ json: { threads, savedAt: '2026-12-26T08:00:00Z' } }),
  );
};

for (const ref of ['vue', 'react'] as const) {
  test(`a pin on a ${ref} story also opens in its own Storybook`, async ({ canvas: _, page, context }) => {
    const canvas = await openStory(page, ref);
    const save = await boxOf(canvas.saveButton);
    await canvas.dropPin(save.x + 10, save.y + 5);
    await canvas.expectCommenting(false);

    await expect
      .poll(() => canvas.linkedAnchor())
      .toMatchObject({ storyId: CARD, storybookId: ref, selector: SAVE });
    await expect(page).toHaveURL(new RegExp(`path=/story/${ref}_${CARD}&pin=`));
    await page.reload();
    await expect(canvas.pin).toBeVisible();

    const own = new Canvas(await context.newPage());
    await own.page.addInitScript((storybookId) => {
      window.ISSUE_COMMENTS = { storybookId };
    }, ref);
    await own.open(CARD, new URL(page.url()).searchParams.get('pin')!);
    await expect(own.pin).toBeVisible();
  });
}

test('comments come from the Storybook of the story', async ({ canvas: _, page }) => {
  await useTracker(page, GITLAB);
  await set(page, { defaultStorybookId: 'vue' });
  const tokens = [PINS.vue, PINS.react, OLD_PIN];
  await useSavedComments(page, 'vue', tokens);
  await useSavedComments(page, 'react', tokens);

  const vue = await openStory(page, 'vue');
  await expect(vue.pin).toHaveText(['1', '3']);
  await vue.frame.getByRole('button', { name: 'Comment 1: Comment 1' }).click();
  await expect(page).toHaveURL(/pin=/);
  await expect(page.getByText(/^Comments from .*2026/)).toBeVisible();

  // Same story id, so only the Storybook tells them apart. The other iframe stays in the page.
  const react = new Canvas(page, 'react');
  await selectCard(page, 'react');
  await expect(react.pin).toHaveText(['2']);
  await expect(page).not.toHaveURL(/pin=/);
  await expect(vue.pin).toHaveCount(0);

  await selectCard(page, 'vue');
  await expect(vue.pin).toHaveText(['1', '3']);
  await expect(react.pin).toHaveCount(0);
});

test('commenting moves along to another Storybook', async ({ canvas: _, page }) => {
  const vue = await openStory(page, 'vue');
  await vue.startCommenting();
  await selectCard(page, 'react');
  const react = new Canvas(page, 'react');
  await expect(react.saveButton).toBeVisible();
  await react.expectCommenting(true);
  await expect(vue.frame.locator('#storybook-pins-overlay[data-commenting]')).toHaveCount(0);
});

test('messages from the iframe of another Storybook are ignored', async ({ canvas: _, page }) => {
  await openStory(page, 'vue');
  await selectCard(page, 'react');
  const react = new Canvas(page, 'react');
  await expect(react.saveButton).toBeVisible();
  await react.startCommenting();

  await page.locator('#storybook-ref-vue').evaluate((iframe: HTMLIFrameElement) => {
    const { __STORYBOOK_ADDONS_CHANNEL__: channel } = iframe.contentWindow as unknown as {
      __STORYBOOK_ADDONS_CHANNEL__: { emit: (type: string) => void };
    };
    channel.emit('issue-comments/cancelled');
  });
  await page.waitForTimeout(300);
  await react.expectCommenting(true);
});

test('stories of a Storybook without the addon have no comment button', async ({ canvas, page }) => {
  await page.goto(`hub/?path=/story/plain_${CARD}`);
  await expect(new Canvas(page, 'plain').saveButton).toBeVisible();
  await expect(canvas.commentToggle).toHaveCount(0);

  await selectCard(page, 'vue');
  await expect(canvas.commentToggle).toBeVisible();
});

test('the own stories of a composed Storybook keep working', async ({ canvas, page }) => {
  await canvas.goto(`hub/?path=/story/${CARD}`);
  const save = await boxOf(canvas.saveButton);
  await canvas.dropPin(save.x + 10, save.y + 5);
  await expect.poll(() => canvas.linkedAnchor()).toMatchObject({ storyId: CARD });
  expect(canvas.linkedAnchor()).not.toHaveProperty('storybookId');
  await page.locator(`[data-ref-id="storybook_internal"][data-item-id="${TALL}"]`).click();
  await expect(page).not.toHaveURL(/pin=/);
});

test('a Storybook only shows its own comments', async ({ canvas, page }) => {
  await useTracker(page, GITLAB, [
    pinIssue(1, 'For Vue', PINS.vue),
    pinIssue(2, 'For React', PINS.react),
    pinIssue(3, 'From before', OLD_PIN),
  ]);
  await set(page, { storybookId: 'react', defaultStorybookId: 'vue' });
  await canvas.open(CARD);
  await expect(canvas.pin).toHaveText(['2']);
});

test('which Storybook a pin belongs to', () => {
  const old = decodeAnchor(OLD_PIN)!;
  const vue = decodeAnchor(PINS.vue)!;
  expect(isFromStorybook(vue, { storybookId: 'vue' })).toBe(true);
  expect(isFromStorybook(vue, { storybookId: 'react' })).toBe(false);
  expect(isFromStorybook(vue, {})).toBe(true);
  expect(isFromStorybook(old, { storybookId: 'react' })).toBe(true);
  expect(isFromStorybook(old, { storybookId: 'react', defaultStorybookId: 'vue' })).toBe(false);
  expect(isFromStorybook(old, { storybookId: 'vue', defaultStorybookId: 'vue' })).toBe(true);
  expect(decodeAnchor(pinOn(SAVE, { storybookId: 1 as unknown as string }))).toBeNull();
});

test('agents only get the comments of their Storybook', async () => {
  const issue = (iid: number, token: string) => ({
    iid,
    title: '',
    description: pinIssue(iid, 'Too tight', token).body,
    web_url: '',
    author: { username: 'alice' },
    created_at: '',
    user_notes_count: 0,
  });
  const original = globalThis.fetch;
  globalThis.fetch = async (input) =>
    Response.json(
      String(input).includes('/issues?')
        ? [issue(1, PINS.vue), issue(2, PINS.react), issue(3, OLD_PIN)]
        : [{ username: 'alice', access_level: 30, state: 'active' }],
    );
  try {
    const { tasks } = await fetchTasks(GITLAB, { entries: {} }, undefined, undefined, {
      storybookId: 'react',
      defaultStorybookId: 'vue',
    });
    expect(tasks.map(({ issue }) => issue)).toEqual(['2']);
    expect(tasks[0].pin).not.toHaveProperty('storybookId');
  } finally {
    globalThis.fetch = original;
  }
});
