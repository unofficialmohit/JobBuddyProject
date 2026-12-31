/** Email finders on/off and importing API keys from JSON. */
export const findersArea = {
  finders: {
    keyRequired: '{{name}} を有効にするには、設定 → API キーで API キーを追加してください。',
    title: 'メール検索',
    intro: '連絡先を探すとき、信頼できる連絡先が見つかるまでこれらを順に実行します。不要なものはオフにしてください。',
    off: 'オフ。連絡先検索では使いません。',
    needs: {
      key: 'API キーが必要です。',
      ai: 'AI プロバイダーが必要です（設定 → AI）。',
      scraper: 'スクレイパー worker が必要です。',
    },
    ready: '準備完了',
    usesScrapy: 'Scrapy を使用',
    addKey: 'API キーで追加',
    on: 'オン',
    offState: 'オフ',
    toggle: '{{name}}: {{state}}',
    saveFailed: '保存できませんでした。もう一度お試しください。',
    empty: 'メール検索はありません',
    name: { website: '会社サイト', scraper: 'Python メール検索', ai: 'AI メール検索', pattern: '一般的な共通アドレス' },
    about: {
      website: '会社サイトに載っているアドレスを読み取ります。',
      scraper:
        '会社サイト、ウェブ検索、地図の掲載情報、アーカイブページ、GitHub、Hacker News の求人投稿、npm、Packagist、Google Play、研究論文を調べ、その後よくある共通アドレスを推測してメールサーバーで確認します。',
      ai: 'AI プロバイダーで人事担当者と会社のアドレス形式を探します。',
      pattern: '実在のものが見つからないとき careers@ などを推測します。',
    },
  },
  keyImport: {
    button: 'インポート',
    title: 'JSON からキーをインポート',
    help: '全プロバイダー共通のテンプレートです。お持ちのキーを入力して貼り付けてください。欠けているキーや空のキーは問題ありません。不明なキー名だけが拒否されます。その後「保存」を押してください。',
    field: 'キー（JSON）',
    copy: 'コピー',
    copied: 'コピーしました',
    submit: 'インポート',
    cancel: 'キャンセル',
    syntax: '読み取れません。{ "name": "value" } の形式にしてください。',
    unknown: '不明なキー：{{names}}',
    done: '{{count}} 件のキー欄を入力しました。保存を押すと反映されます。',
    nothing: 'インポートするものがありません：すべて空です。',
  },
};
