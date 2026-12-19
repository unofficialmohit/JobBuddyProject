/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: '{{step}} est encore nécessaire.',
    stepsLabel: 'Étapes de configuration',
    stepOf: 'Étape {{n}} sur {{total}}',
    account: 'Compte',
    done: 'terminé',
    optional: '(facultatif)',
    saveContinue: 'Enregistrer et continuer',
    uploadContinue: 'Téléverser et continuer',
    saveFinish: 'Enregistrer et terminer',
    steps: {
      ai: {
        title: 'Fournisseur d’IA',
        intro: 'Facultatif. Utilisez une clé de l’un de ces fournisseurs, ou passez et utilisez les modèles.',
      },
      resume: {
        title: 'CV',
        intro: 'Votre CV est joint aux e-mails et renseigne vos informations.',
      },
      profile: {
        title: 'Vos informations',
        intro: 'Les offres sont notées selon celles-ci. Les compétences comptent le plus.',
      },
      smtp: {
        title: 'Compte e-mail',
        intro: 'Les e-mails partent de votre propre boîte, et les réponses y sont lues.',
      },
      sending: {
        title: 'Règles d’envoi',
        intro:
          'Combien d’e-mails partent, quand, et quand les relances sont envoyées. Les valeurs par défaut conviennent à une boîte personnelle.',
      },
      keys: {
        title: 'Autres sources',
        intro: 'Facultatif. Clés pour d’autres sources d’offres et outils de recherche d’e-mails.',
      },
    },
  },
};
