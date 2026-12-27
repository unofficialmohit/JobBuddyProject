/** Email finders on/off and importing API keys from JSON. */
export const findersArea = {
  finders: {
    keyRequired: 'Add an API key for {{name}} in Settings → API keys to turn it on.',
    title: 'Email finders',
    rowHint: 'Choose which finders look for contacts',
    intro:
      'When you look for contacts, these finders run in order until a confident contact is found. Turn off the ones you do not want.',
    off: 'Off. Contact searches skip it.',
    needs: {
      key: 'Needs an API key.',
      ai: 'Needs an AI provider (Settings → AI).',
      scraper: 'Needs the scraper worker.',
    },
    ready: 'Ready',
    usesScrapy: 'Uses Scrapy',
    addKey: 'Add it in API keys',
    on: 'on',
    offState: 'off',
    toggle: '{{name}}: {{state}}',
    saveFailed: 'Could not save. Try again.',
    empty: 'No email finders',
    name: {
      website: 'Company website',
      scraper: 'Python email finder',
      ai: 'AI email finder',
      pattern: 'Common inboxes',
    },
    about: {
      website: 'Reads the company website for published addresses.',
      scraper:
        'Reads the company site, web search, map listings, archived pages, GitHub, Hacker News hiring posts, npm, Packagist, Google Play and research papers, then guesses common inboxes and checks them with the mail server.',
      ai: "Uses your AI provider to find HR people and the company's address format.",
      pattern: 'Guesses inboxes like careers@ when nothing real was found.',
    },
  },
  keyImport: {
    button: 'Import',
    title: 'Import keys from JSON',
    help: 'One template for every provider. Fill in the keys you have and paste it back: missing or empty keys are fine, only unknown key names are refused. Press Save afterwards to keep them.',
    field: 'Keys (JSON)',
    copy: 'Copy',
    copied: 'Copied',
    submit: 'Import',
    cancel: 'Cancel',
    syntax: 'Could not read this. Use pairs like { "name": "value" }.',
    unknown: 'Unknown keys: {{names}}',
    done: 'Filled {{count}} key fields. Press Save to keep them.',
    nothing: 'Nothing to import: every value is empty.',
  },
};
