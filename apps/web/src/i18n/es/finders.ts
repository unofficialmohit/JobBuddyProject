/** Email finders on/off and importing API keys from JSON. */
export const findersArea = {
  finders: {
    keyRequired: 'Añade una clave de API de {{name}} en Ajustes → Claves de API para activarlo.',
    title: 'Buscadores de correo',
    rowHint: 'Elige qué buscadores buscan contactos',
    intro:
      'Al buscar contactos, estos buscadores se ejecutan en orden hasta encontrar un contacto fiable. Desactiva los que no quieras.',
    off: 'Desactivado. La búsqueda de contactos lo omite.',
    needs: {
      key: 'Necesita una clave de API.',
      ai: 'Necesita un proveedor de IA (Ajustes → IA).',
      scraper: 'Necesita el worker de scraping.',
    },
    ready: 'Listo',
    usesScrapy: 'Usa Scrapy',
    addKey: 'Añádela en Claves de API',
    on: 'activado',
    offState: 'desactivado',
    toggle: '{{name}}: {{state}}',
    saveFailed: 'No se pudo guardar. Inténtalo de nuevo.',
    empty: 'No hay buscadores de correo',
    name: {
      website: 'Sitio web de la empresa',
      scraper: 'Buscador de correo Python',
      ai: 'Buscador de correo con IA',
      pattern: 'Buzones comunes',
    },
    about: {
      website: 'Lee las direcciones publicadas en el sitio de la empresa.',
      scraper:
        'Lee el sitio de la empresa, la búsqueda web, fichas de mapas, páginas archivadas, GitHub, anuncios de empleo en Hacker News, npm, Packagist, Google Play y artículos científicos; luego adivina buzones comunes y los comprueba con el servidor de correo.',
      ai: 'Usa tu proveedor de IA para encontrar personas de RR. HH. y el formato de direcciones de la empresa.',
      pattern: 'Adivina buzones como careers@ cuando no se encuentra nada real.',
    },
  },
  keyImport: {
    button: 'Importar',
    title: 'Importar claves desde JSON',
    help: 'Una plantilla para todos los proveedores. Rellena las claves que tengas y pégala de nuevo: las claves que falten o estén vacías no importan, solo se rechazan nombres desconocidos. Después pulsa Guardar.',
    field: 'Claves (JSON)',
    copy: 'Copiar',
    copied: 'Copiado',
    submit: 'Importar',
    cancel: 'Cancelar',
    syntax: 'No se pudo leer. Usa pares como { "name": "value" }.',
    unknown: 'Claves desconocidas: {{names}}',
    done: 'Se rellenaron {{count}} campos de clave. Pulsa Guardar para conservarlos.',
    nothing: 'Nada que importar: todos los valores están vacíos.',
  },
};
