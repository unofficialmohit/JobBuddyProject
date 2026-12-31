/** Questions before something that cannot be taken back. */
export const askArea = {
  ask: {
    logOut: {
      title: 'ログアウトしますか？',
      body: 'このブラウザで再度ログインが必要になります。',
      keep: 'ログインしたままにする',
    },
    deleteContact: {
      title: '{{name}}を削除しますか？',
      body: '連絡先はJobBuddyから削除されます。送信済みのメールには影響しません。',
    },
    dontSend: {
      title: 'このメールを送信しませんか？',
      body: '下書きとフォローアップがキャンセルされます。',
    },
    cancelEmail: {
      title: 'このメールをキャンセルしますか？',
      stopTitle: 'フォローアップを停止しますか？',
      body: '送信されません。この操作は取り消せません。',
      keep: '残す',
      done: 'キャンセル済み',
    },
    sendNow: {
      title: 'このメールを今すぐ送信しますか？',
      body: '送信時間帯と1日の上限に関係なく、すぐに送信されます。',
    },
  },
};
