/** Email finders on/off and importing API keys from JSON. */
export const findersArea = {
  finders: {
    keyRequired: 'Ajoutez une clé API pour {{name}} dans Paramètres → Clés API pour l’activer.',
    title: 'Recherche d’e-mails',
    rowHint: 'Choisissez les outils qui cherchent des contacts',
    intro:
      'Pour chercher des contacts, ces outils s’exécutent dans l’ordre jusqu’à trouver un contact fiable. Désactivez ceux que vous ne voulez pas.',
    off: 'Désactivé. La recherche de contacts l’ignore.',
    needs: {
      key: 'Nécessite une clé d’API.',
      ai: 'Nécessite un fournisseur d’IA (Réglages → IA).',
      scraper: 'Nécessite le worker de scraping.',
    },
    ready: 'Prêt',
    usesScrapy: 'Utilise Scrapy',
    addKey: 'Ajoutez-la dans Clés d’API',
    on: 'activé',
    offState: 'désactivé',
    toggle: '{{name}} : {{state}}',
    saveFailed: 'Enregistrement impossible. Réessayez.',
    empty: 'Aucun outil de recherche d’e-mails',
    name: {
      website: 'Site de l’entreprise',
      scraper: 'Recherche d’e-mails Python',
      ai: 'Recherche d’e-mails par IA',
      pattern: 'Boîtes courantes',
    },
    about: {
      website: 'Lit les adresses publiées sur le site de l’entreprise.',
      scraper:
        'Lit le site de l’entreprise, la recherche web, les fiches cartographiques, les pages archivées, GitHub, les offres sur Hacker News, npm, Packagist, Google Play et les articles scientifiques, puis devine des boîtes courantes et les vérifie auprès du serveur de messagerie.',
      ai: 'Utilise votre fournisseur d’IA pour trouver les RH et le format d’adresse de l’entreprise.',
      pattern: 'Devine des boîtes comme careers@ quand rien de réel n’est trouvé.',
    },
  },
  keyImport: {
    button: 'Importer',
    title: 'Importer des clés depuis JSON',
    help: 'Un seul modèle pour tous les fournisseurs. Remplissez les clés que vous avez et collez-le : les clés absentes ou vides sont acceptées, seuls les noms inconnus sont refusés. Appuyez ensuite sur Enregistrer.',
    field: 'Clés (JSON)',
    copy: 'Copier',
    copied: 'Copié',
    submit: 'Importer',
    cancel: 'Annuler',
    syntax: 'Lecture impossible. Utilisez des paires comme { "name": "value" }.',
    unknown: 'Clés inconnues : {{names}}',
    done: '{{count}} champs de clé remplis. Appuyez sur Enregistrer pour les conserver.',
    nothing: 'Rien à importer : toutes les valeurs sont vides.',
  },
};
