import type { StorybookConfig } from '@storybook/react-vite';

/** Shows the stories of other Storybooks. They have the same story ids, as ports of a library do. */
const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../storybook/*.stories.tsx'],
  addons: ['storybook-addon-issue-comments'],
  refs: {
    vue: { title: 'Vue', url: '../vue' },
    react: { title: 'React', url: '../react/' },
    plain: { title: 'Without the addon', url: '../plain' },
  },
};

export default config;
