/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: '{{step}} fehlt noch.',
    stepsLabel: 'Einrichtungsschritte',
    stepOf: 'Schritt {{n}} von {{total}}',
    account: 'Konto',
    done: 'erledigt',
    optional: '(optional)',
    saveContinue: 'Speichern und weiter',
    uploadContinue: 'Hochladen und weiter',
    saveFinish: 'Speichern und fertig',
    steps: {
      ai: {
        title: 'KI-Anbieter',
        intro: 'Optional. Nutze einen Schlüssel eines dieser Anbieter oder überspring das und nutze Vorlagen.',
      },
      resume: {
        title: 'Lebenslauf',
        intro: 'Dein Lebenslauf wird den E-Mails angehängt und füllt deine Angaben aus.',
      },
      profile: {
        title: 'Deine Angaben',
        intro: 'Jobs werden danach bewertet. Fähigkeiten zählen am meisten.',
      },
      smtp: {
        title: 'E-Mail-Konto',
        intro: 'E-Mails gehen von deinem eigenen Postfach raus, und Antworten werden dort gelesen.',
      },
      sending: {
        title: 'Versandregeln',
        intro:
          'Wie viele E-Mails wann rausgehen und wann nachgefasst wird. Die Standardwerte passen zu einem privaten Postfach.',
      },
      keys: {
        title: 'Weitere Quellen',
        intro: 'Optional. Schlüssel für weitere Jobquellen und E-Mail-Finder.',
      },
    },
  },
};
