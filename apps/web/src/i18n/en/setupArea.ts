/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: '{{step}} is still needed.',
    stepsLabel: 'Setup steps',
    stepOf: 'Step {{n}} of {{total}}',
    account: 'Account',
    done: 'done',
    optional: '(optional)',
    saveContinue: 'Save and continue',
    uploadContinue: 'Upload and continue',
    saveFinish: 'Save and finish',
    steps: {
      ai: {
        title: 'AI provider',
        intro: 'Optional. Bring a key from any of these providers, or skip and use templates.',
      },
      resume: {
        title: 'Resume',
        intro: 'Your resume is attached to emails and fills in your details.',
      },
      profile: {
        title: 'Your details',
        intro: 'Jobs are scored against these. Skills matter most.',
      },
      smtp: {
        title: 'Email account',
        intro: 'Emails go out from your own mailbox, and replies are read from it.',
      },
      sending: {
        title: 'Sending rules',
        intro: 'How many emails go out, when, and when follow-ups are sent. The defaults suit a personal mailbox.',
      },
      keys: {
        title: 'More sources',
        intro: 'Optional. Keys for more job sources and email finders.',
      },
    },
  },
};
