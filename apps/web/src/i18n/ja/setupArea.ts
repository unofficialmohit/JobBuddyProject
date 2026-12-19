/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: '{{step}}がまだ必要です。',
    stepsLabel: 'セットアップの手順',
    stepOf: 'ステップ {{n}} / {{total}}',
    account: 'アカウント',
    done: '完了',
    optional: '（任意）',
    saveContinue: '保存して次へ',
    uploadContinue: 'アップロードして次へ',
    saveFinish: '保存して完了',
    steps: {
      ai: {
        title: 'AIプロバイダー',
        intro: '任意です。いずれかのプロバイダーのキーを用意するか、スキップしてテンプレートを使います。',
      },
      resume: {
        title: '履歴書',
        intro: '履歴書はメールに添付され、あなたの情報の入力にも使われます。',
      },
      profile: {
        title: 'あなたの情報',
        intro: '求人はこの情報をもとに採点されます。スキルが最も重要です。',
      },
      smtp: {
        title: 'メールアカウント',
        intro: 'メールはあなたのメールボックスから送信され、返信もそこから読み取られます。',
      },
      sending: {
        title: '送信ルール',
        intro:
          '送信数、送信時間、フォローアップのタイミングを設定します。初期設定は個人のメールボックスに適しています。',
      },
      keys: {
        title: 'その他のソース',
        intro: '任意です。追加の求人ソースやメール検索サービスのキーを設定します。',
      },
    },
  },
};
