/** Email finders on/off and importing API keys from JSON. */
export const findersArea = {
  finders: {
    keyRequired: 'Adicione uma chave de API para {{name}} em Configurações → Chaves de API para ativá-lo.',
    title: 'Buscadores de e-mail',
    rowHint: 'Escolha quais buscadores procuram contatos',
    intro:
      'Ao procurar contatos, estes buscadores rodam em ordem até achar um contato confiável. Desative os que não quiser.',
    off: 'Desligado. A busca de contatos o ignora.',
    needs: {
      key: 'Precisa de uma chave de API.',
      ai: 'Precisa de um provedor de IA (Configurações → IA).',
      scraper: 'Precisa do worker de scraping.',
    },
    ready: 'Pronto',
    usesScrapy: 'Usa o Scrapy',
    addKey: 'Adicione em Chaves de API',
    on: 'ligado',
    offState: 'desligado',
    toggle: '{{name}}: {{state}}',
    saveFailed: 'Não foi possível salvar. Tente de novo.',
    empty: 'Nenhum buscador de e-mail',
    name: {
      website: 'Site da empresa',
      scraper: 'Buscador de e-mail Python',
      ai: 'Buscador de e-mail com IA',
      pattern: 'Caixas comuns',
    },
    about: {
      website: 'Lê os endereços publicados no site da empresa.',
      scraper:
        'Lê o site da empresa, a busca na web, fichas de mapas, páginas arquivadas, GitHub, vagas no Hacker News, npm, Packagist, Google Play e artigos científicos, depois adivinha caixas comuns e as confere com o servidor de e-mail.',
      ai: 'Usa seu provedor de IA para achar pessoas de RH e o formato de endereço da empresa.',
      pattern: 'Adivinha caixas como careers@ quando nada real é encontrado.',
    },
  },
  keyImport: {
    button: 'Importar',
    title: 'Importar chaves de JSON',
    help: 'Um modelo para todos os provedores. Preencha as chaves que tiver e cole de volta: chaves ausentes ou vazias não tem problema, só nomes desconhecidos são recusados. Depois toque em Salvar.',
    field: 'Chaves (JSON)',
    copy: 'Copiar',
    copied: 'Copiado',
    submit: 'Importar',
    cancel: 'Cancelar',
    syntax: 'Não foi possível ler. Use pares como { "name": "value" }.',
    unknown: 'Chaves desconhecidas: {{names}}',
    done: '{{count}} campos de chave preenchidos. Toque em Salvar para mantê-los.',
    nothing: 'Nada para importar: todos os valores estão vazios.',
  },
};
