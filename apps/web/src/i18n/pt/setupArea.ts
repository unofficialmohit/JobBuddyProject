/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: '{{step}} ainda é necessário.',
    stepsLabel: 'Etapas da configuração',
    stepOf: 'Etapa {{n}} de {{total}}',
    account: 'Conta',
    done: 'concluído',
    optional: '(opcional)',
    saveContinue: 'Salvar e continuar',
    uploadContinue: 'Enviar e continuar',
    saveFinish: 'Salvar e concluir',
    steps: {
      ai: {
        title: 'Provedor de IA',
        intro: 'Opcional. Use uma chave de qualquer um destes provedores, ou pule e use modelos.',
      },
      resume: {
        title: 'Currículo',
        intro: 'Seu currículo é anexado aos e-mails e preenche seus dados.',
      },
      profile: {
        title: 'Seus dados',
        intro: 'As vagas são pontuadas com base nisto. As habilidades pesam mais.',
      },
      smtp: {
        title: 'Conta de e-mail',
        intro: 'Os e-mails saem da sua própria caixa, e as respostas são lidas nela.',
      },
      sending: {
        title: 'Regras de envio',
        intro:
          'Quantos e-mails saem, quando, e quando os acompanhamentos são enviados. Os padrões servem para uma caixa pessoal.',
      },
      keys: {
        title: 'Mais fontes',
        intro: 'Opcional. Chaves para mais fontes de vagas e buscadores de e-mail.',
      },
    },
  },
};
