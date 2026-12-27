/** Email finders on/off and importing API keys from JSON. */
export const findersArea = {
  finders: {
    keyRequired:
      'Füge unter Einstellungen → API-Schlüssel einen API-Schlüssel für {{name}} hinzu, um es einzuschalten.',
    title: 'E-Mail-Finder',
    rowHint: 'Wähle, welche Finder Kontakte suchen',
    intro:
      'Bei der Kontaktsuche laufen diese Finder der Reihe nach, bis ein verlässlicher Kontakt gefunden ist. Schalte aus, was du nicht willst.',
    off: 'Aus. Die Kontaktsuche überspringt ihn.',
    needs: {
      key: 'Braucht einen API-Schlüssel.',
      ai: 'Braucht einen KI-Anbieter (Einstellungen → KI).',
      scraper: 'Braucht den Scraper-Worker.',
    },
    ready: 'Bereit',
    usesScrapy: 'Verwendet Scrapy',
    addKey: 'In den API-Schlüsseln hinzufügen',
    on: 'an',
    offState: 'aus',
    toggle: '{{name}}: {{state}}',
    saveFailed: 'Speichern fehlgeschlagen. Versuche es erneut.',
    empty: 'Keine E-Mail-Finder',
    name: {
      website: 'Firmenwebsite',
      scraper: 'Python-E-Mail-Finder',
      ai: 'KI-E-Mail-Finder',
      pattern: 'Übliche Postfächer',
    },
    about: {
      website: 'Liest veröffentlichte Adressen von der Firmenwebsite.',
      scraper:
        'Liest die Firmenwebsite, Websuche, Karteneinträge, archivierte Seiten, GitHub, Stellenbeiträge auf Hacker News, npm, Packagist, Google Play und Fachartikel, rät dann übliche Postfächer und prüft sie beim Mailserver.',
      ai: 'Nutzt deinen KI-Anbieter, um HR-Personen und das Adressformat der Firma zu finden.',
      pattern: 'Rät Postfächer wie careers@, wenn nichts Echtes gefunden wurde.',
    },
  },
  keyImport: {
    button: 'Importieren',
    title: 'Schlüssel aus JSON importieren',
    help: 'Eine Vorlage für alle Anbieter. Trage die vorhandenen Schlüssel ein und füge sie wieder ein: fehlende oder leere Schlüssel sind in Ordnung, nur unbekannte Namen werden abgelehnt. Danach auf Speichern tippen.',
    field: 'Schlüssel (JSON)',
    copy: 'Kopieren',
    copied: 'Kopiert',
    submit: 'Importieren',
    cancel: 'Abbrechen',
    syntax: 'Nicht lesbar. Nutze Paare wie { "name": "value" }.',
    unknown: 'Unbekannte Schlüssel: {{names}}',
    done: '{{count}} Schlüsselfelder ausgefüllt. Zum Behalten auf Speichern tippen.',
    nothing: 'Nichts zu importieren: alle Werte sind leer.',
  },
};
