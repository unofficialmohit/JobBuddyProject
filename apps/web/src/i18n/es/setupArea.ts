/** First-run setup wizard. */
export const setupArea = {
  setup: {
    stillNeeded: 'Todavía falta: {{step}}.',
    stepsLabel: 'Pasos de configuración',
    stepOf: 'Paso {{n}} de {{total}}',
    account: 'Cuenta',
    done: 'hecho',
    optional: '(opcional)',
    saveContinue: 'Guardar y continuar',
    uploadContinue: 'Subir y continuar',
    saveFinish: 'Guardar y finalizar',
    steps: {
      ai: {
        title: 'Proveedor de IA',
        intro: 'Opcional. Usa una clave de cualquiera de estos proveedores, u omite este paso y usa plantillas.',
      },
      resume: {
        title: 'Currículum',
        intro: 'Tu currículum se adjunta a los correos y completa tus datos.',
      },
      profile: {
        title: 'Tus datos',
        intro: 'Los empleos se puntúan según estos datos. Lo más importante son las habilidades.',
      },
      smtp: {
        title: 'Cuenta de correo',
        intro: 'Los correos salen desde tu propio buzón y las respuestas se leen desde él.',
      },
      sending: {
        title: 'Reglas de envío',
        intro:
          'Cuántos correos salen, cuándo y cuándo se envían los seguimientos. Los valores predeterminados sirven para un buzón personal.',
      },
      keys: {
        title: 'Más fuentes',
        intro: 'Opcional. Claves para más fuentes de empleo y buscadores de correos.',
      },
    },
  },
};
