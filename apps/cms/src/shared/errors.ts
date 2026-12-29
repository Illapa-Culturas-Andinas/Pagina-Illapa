import { l } from './i18n.ts'

/** Mensajes de error del servidor, en los tres idiomas del panel. Se muestran con `say(req, …)`. */
export const errors = {
  signIn: l('Inicie sesión.', 'Sign in first.', 'Inicie a sessão.'),
  noSiteAccess: l(
    'No tiene acceso a ese sitio.',
    'You do not have access to that site.',
    'Você não tem acesso a esse site.',
  ),
  reservedSlug: l(
    'Ese nombre está reservado por la web.',
    'That name is reserved by the website.',
    'Esse nome está reservado pelo site.',
  ),
  ownParent: l(
    'Una categoría no puede ser su propia superior.',
    'A category cannot be its own parent.',
    'Uma categoria não pode ser sua própria superior.',
  ),
  assistantDraftsOnly: l(
    'El asistente solo puede guardar borradores.',
    'The assistant can only save drafts.',
    'O assistente só pode salvar rascunhos.',
  ),
  needsApproval: l(
    'Este sitio requiere aprobación: marque «Lista para revisar», guarde el borrador y un administrador la publicará.',
    'This site requires approval: tick "Ready for review", save the draft and an administrator will publish it.',
    'Este site exige aprovação: marque «Pronta para revisão», salve o rascunho e um administrador a publicará.',
  ),
  targetSite: l('Indique el sitio de destino.', 'Choose the target site.', 'Indique o site de destino.'),
  alreadyInSite: l(
    'La página ya pertenece a ese sitio.',
    'The page already belongs to that site.',
    'A página já pertence a esse site.',
  ),
  copyExists: (title: string) =>
    l(
      `Esta página ya tiene copia en ese sitio: «${title}».`,
      `This page already has a copy on that site: "${title}".`,
      `Esta página já tem cópia nesse site: «${title}».`,
    ),
  pathTaken: (path: string, title: string) =>
    l(
      `La ruta ${path} ya la usa «${title}».`,
      `The path ${path} is already used by "${title}".`,
      `O caminho ${path} já é usado por «${title}».`,
    ),
  siteIdFormat: l(
    'Use minúsculas, números y guiones (por ejemplo marca-en).',
    'Use lowercase letters, numbers and hyphens (for example brand-en).',
    'Use minúsculas, números e hifens (por exemplo marca-pt).',
  ),
  urlProtocol: l('Use http:// o https://', 'Use http:// or https://', 'Use http:// ou https://'),
  urlInvalid: l('Dirección no válida.', 'Invalid address.', 'Endereço inválido.'),
  redirectTarget: l(
    'Use una ruta del sitio (/tours/) o una dirección completa que empiece por https://.',
    'Use a site path (/tours/) or a full address starting with https://.',
    'Use um caminho do site (/tours/) ou um endereço completo começando com https://.',
  ),
  importTooLarge: (max: number) =>
    l(
      `La carga admite hasta ${max} redirecciones por vez.`,
      `An import accepts up to ${max} redirects at a time.`,
      `A carga aceita até ${max} redirecionamentos por vez.`,
    ),
  indexNeedsCategory: l(
    'Para ser la portada de una categoría, la página debe pertenecer a esa categoría.',
    'To be the front page of a category, the page must belong to that category.',
    'Para ser a capa de uma categoria, a página deve pertencer a essa categoria.',
  ),
  sitePath: l(
    'Use una ruta del sitio, por ejemplo /tours/cusco/.',
    'Use a site path, for example /tours/cusco/.',
    'Use um caminho do site, por exemplo /tours/cusco/.',
  ),
  passwordLength: (min: number) =>
    l(
      `La contraseña debe tener al menos ${min} caracteres.`,
      `The password must be at least ${min} characters long.`,
      `A senha deve ter pelo menos ${min} caracteres.`,
    ),
  ownAccount: l(
    'No puede eliminar su propia cuenta.',
    'You cannot delete your own account.',
    'Você não pode excluir sua própria conta.',
  ),
  categoryInUse: l(
    'Esta categoría tiene páginas o subcategorías: muévalas o bórrelas antes.',
    'This category has pages or subcategories: move or delete them first.',
    'Esta categoria tem páginas ou subcategorias: mova-as ou exclua-as antes.',
  ),
  templateInUse: l(
    'Hay páginas que usan esta plantilla: cámbieles la plantilla o bórrelas antes.',
    'There are pages using this template: change their template or delete them first.',
    'Há páginas que usam este modelo: troque o modelo delas ou exclua-as antes.',
  ),
  siteInUse: l(
    'Este sitio tiene contenido: borre antes sus páginas, categorías y redirecciones.',
    'This site has content: delete its pages, categories and redirects first.',
    'Este site tem conteúdo: exclua antes suas páginas, categorias e redirecionamentos.',
  ),
  tooManyAttempts: l(
    'Demasiados intentos. Espere unos minutos y vuelva a probar.',
    'Too many attempts. Wait a few minutes and try again.',
    'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  ),
  totpRequired: l(
    'Escriba el código de verificación de su aplicación de autenticación.',
    'Enter the verification code from your authenticator app.',
    'Digite o código de verificação do seu aplicativo de autenticação.',
  ),
  codeSent: l(
    'Le enviamos un código a su correo. Escríbalo en «Código de verificación» y pulse otra vez el botón de entrar.',
    'We sent a code to your email. Type it in "Verification code" and press the sign-in button again.',
    'Enviamos um código para o seu e-mail. Digite-o em «Código de verificação» e pressione de novo o botão de entrar.',
  ),
  codeWrong: l(
    'El código no es válido o ya caducó. Deje el campo vacío y entre otra vez para recibir uno nuevo.',
    'The code is not valid or has expired. Leave the field empty and sign in again to get a new one.',
    'O código não é válido ou já expirou. Deixe o campo vazio e entre de novo para receber outro.',
  ),
  codeNotSent: l(
    'No se pudo enviar el código por correo. Inténtelo más tarde o avise a un administrador.',
    'The code could not be sent by email. Try again later or tell an administrator.',
    'Não foi possível enviar o código por e-mail. Tente mais tarde ou avise um administrador.',
  ),
  codeSubject: (brand: string) =>
    l(`${brand} · código de verificación`, `${brand} · verification code`, `${brand} · código de verificação`),
  codeBody: (code: string, minutes: number) =>
    l(
      `Su código de verificación es ${code}. Caduca en ${minutes} minutos y sirve una sola vez.\n\nSi no lo pidió, alguien conoce su contraseña: cámbiela.`,
      `Your verification code is ${code}. It expires in ${minutes} minutes and works only once.\n\nIf you did not ask for it, someone knows your password: change it.`,
      `Seu código de verificação é ${code}. Expira em ${minutes} minutos e serve uma única vez.\n\nSe você não o pediu, alguém conhece sua senha: troque-a.`,
    ),
  totpInvalid: l(
    'El código no es válido o ya caducó.',
    'The code is not valid or has expired.',
    'O código não é válido ou já expirou.',
  ),
  totpAlreadyOn: l(
    'La verificación en dos pasos ya está activa.',
    'Two-step verification is already on.',
    'A verificação em duas etapas já está ativa.',
  ),
  totpResetDenied: l(
    'No puede restablecer la verificación de esa cuenta: la de un editor la restablece un administrador; la de un administrador, solo el principal.',
    "You cannot reset that account's verification: an administrator resets an editor's, and only the main administrator resets another administrator's.",
    'Você não pode redefinir a verificação dessa conta: a de um editor é redefinida por um administrador; a de um administrador, só pelo principal.',
  ),
  principalProtected: l(
    'El administrador principal no se puede eliminar.',
    'The main administrator cannot be deleted.',
    'O administrador principal não pode ser excluído.',
  ),
  principalEmailFixed: l(
    'El correo del administrador principal se cambia en la configuración del servidor (PRINCIPAL_ADMIN_EMAIL).',
    "The main administrator's email is changed in the server configuration (PRINCIPAL_ADMIN_EMAIL).",
    'O e-mail do administrador principal é alterado na configuração do servidor (PRINCIPAL_ADMIN_EMAIL).',
  ),
  invitation: (name: string, brand: string, hours: number, isNew: boolean) => ({
    subject: isNew
      ? l(`${brand} · cree su contraseña`, `${brand} · create your password`, `${brand} · crie sua senha`)
      : l(`${brand} · nueva contraseña`, `${brand} · new password`, `${brand} · nova senha`),
    hello: isNew
      ? l(
          `Hola, ${name}. Tiene una cuenta en el panel de ${brand}. Para usarla, cree su contraseña.`,
          `Hello, ${name}. You have an account on the ${brand} panel. To use it, create your password.`,
          `Olá, ${name}. Você tem uma conta no painel de ${brand}. Para usá-la, crie sua senha.`,
        )
      : l(
          `Hola, ${name}. Un administrador de ${brand} le envía este enlace para elegir una contraseña nueva.`,
          `Hello, ${name}. A ${brand} administrator sent you this link to choose a new password.`,
          `Olá, ${name}. Um administrador de ${brand} enviou este link para você escolher uma nova senha.`,
        ),
    action: l('Crear mi contraseña', 'Create my password', 'Criar minha senha'),
    note: l(
      `El enlace es personal, sirve una vez y caduca en ${hours} horas. Después entrará con su correo, su contraseña y un código que le enviaremos. Si no esperaba este mensaje, ignórelo.`,
      `The link is personal, works once and expires in ${hours} hours. Then you will sign in with your email, your password and a code we will send you. If you did not expect this message, ignore it.`,
      `O link é pessoal, serve uma vez e expira em ${hours} horas. Depois você entrará com seu e-mail, sua senha e um código que enviaremos. Se não esperava esta mensagem, ignore-a.`,
    ),
  }),
  invitationNotSent: l(
    'No se pudo enviar el correo con el enlace, así que no se guardó nada. Inténtelo de nuevo en unos minutos.',
    'The email with the link could not be sent, so nothing was saved. Try again in a few minutes.',
    'Não foi possível enviar o e-mail com o link, então nada foi salvo. Tente de novo em alguns minutos.',
  ),
  inviteDenied: l(
    'No puede enviar un enlace a esa cuenta.',
    'You cannot send a link to that account.',
    'Você não pode enviar um link para essa conta.',
  ),
  passwordIsPersonal: l(
    'Cada persona crea su contraseña: envíele un enlace desde su ficha.',
    'Each person creates their own password: send them a link from their account page.',
    'Cada pessoa cria sua senha: envie um link pela ficha dela.',
  ),
  linkExpired: l(
    'El enlace no es válido o ya caducó.',
    'The link is not valid or has expired.',
    'O link não é válido ou já expirou.',
  ),
  mailDomain: l(
    'Ese dominio no existe o no recibe correo. Revise lo que va después de la @.',
    'That domain does not exist or does not receive email. Check the part after the @.',
    'Esse domínio não existe ou não recebe e-mail. Verifique o que vem depois da @.',
  ),
}
