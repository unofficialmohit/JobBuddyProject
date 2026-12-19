/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: '仍需要{{step}}。',
    stepsLabel: '设置步骤',
    stepOf: '第 {{n}} 步，共 {{total}} 步',
    account: '账号',
    done: '已完成',
    optional: '（可选）',
    saveContinue: '保存并继续',
    uploadContinue: '上传并继续',
    saveFinish: '保存并完成',
    steps: {
      ai: {
        title: 'AI 服务商',
        intro: '可选。使用下列任一服务商的密钥，或跳过并使用模板。',
      },
      resume: {
        title: '简历',
        intro: '你的简历会作为邮件附件，并用于填写你的信息。',
      },
      profile: {
        title: '个人信息',
        intro: '职位会按这些信息打分，技能最重要。',
      },
      smtp: {
        title: '邮箱账号',
        intro: '邮件从你自己的邮箱发出，回复也从中读取。',
      },
      sending: {
        title: '发送规则',
        intro: '发送多少封邮件、何时发送，以及何时跟进。默认值适合个人邮箱。',
      },
      keys: {
        title: '更多来源',
        intro: '可选。更多职位来源和邮箱查找工具的密钥。',
      },
    },
  },
};
