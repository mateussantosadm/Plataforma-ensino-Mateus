'use strict';

const OsmAuthSecurity = (() => {
  const minimumPasswordLength = 12;
  const recoveryUrl = new URL(window.location.href);
  const recoveryIntent = recoveryUrl.searchParams.get('recuperar') === '1';
  const recoveryCallback = recoveryIntent && recoveryUrl.searchParams.has('code');

  function validPassword(password) {
    return [...password].length >= minimumPasswordLength && new TextEncoder().encode(password).length <= 72;
  }

  function rpcMissing(error) {
    return error?.code === 'PGRST202';
  }

  function create({client, app, el, bounded, onContinue, onLogin, onBack, fmtAccessDate, browserDescription}) {
    let recoveryUser = null;
    let passwordChanged = false;
    let recoveryClosed = false;
    window.addEventListener('pagehide', () => app.querySelector('#totp-enrollment')?.replaceChildren());

    async function result(promise) {
      const {data, error} = await bounded(promise);
      if (error) throw error;
      return data;
    }

    async function assurance() {
      const level = await result(client.auth.mfa.getAuthenticatorAssuranceLevel());
      if (!['aal1', 'aal2'].includes(level?.currentLevel)) throw Error('Nível de autenticação indisponível');
      return level;
    }

    function onAuthEvent(event, session) {
      if (event === 'PASSWORD_RECOVERY' && recoveryCallback && !recoveryClosed) {
        recoveryUser = session?.user?.id || null;
      }
      if (event === 'SIGNED_OUT') recoveryUser = null;
    }

    function button(label, run, primary = false) {
      const node = el('button', label, primary ? 'btn full' : 'btn secondary full');
      node.type = 'button';
      node.onclick = run;
      return node;
    }

    function panel(title, description) {
      const node = el('section', undefined, 'card authbox');
      node.append(el('h1', title));
      if (description) node.append(el('p', description, 'muted'));
      app.replaceChildren(node);
      window.scrollTo(0, 0);
      return node;
    }

    function notice(parent) {
      const node = el('p', '', 'muted');
      node.setAttribute('role', 'status');
      parent.append(node);
      return node;
    }

    function field(form, label, id, type, autocomplete) {
      const text = el('label', label);
      text.htmlFor = id;
      const input = el('input');
      input.id = id;
      input.type = type;
      input.required = true;
      if (autocomplete) input.autocomplete = autocomplete;
      form.append(text, input);
      return input;
    }

    function submit(form, label) {
      const node = el('button', label, 'btn full');
      node.type = 'submit';
      form.append(node);
      return node;
    }

    function codeField(form) {
      const code = field(form, 'Código de seis dígitos', 'totp-code', 'text', 'one-time-code');
      code.inputMode = 'numeric';
      code.pattern = '[0-9]{6}';
      code.maxLength = 6;
      return code;
    }

    async function verify(factorId, code) {
      if (!/^[0-9]{6}$/.test(code)) throw Error('Código inválido');
      await result(client.auth.mfa.challengeAndVerify({factorId, code}));
      if ((await assurance()).currentLevel !== 'aal2') throw Error('Sessão ainda não confirmada');
    }

    function requestPasswordReset() {
      const node = panel('Recuperar senha', 'Abra o link recebido neste mesmo navegador para cadastrar uma nova senha.');
      const form = el('form');
      const email = field(form, 'E-mail da conta', 'reset-email', 'email', 'email');
      const send = submit(form, 'Solicitar link de recuperação');
      node.append(form);
      const status = notice(node);
      node.append(button('Voltar ao login', onLogin));
      form.onsubmit = async event => {
        event.preventDefault();
        if (send.disabled) return;
        send.disabled = true;
        status.textContent = 'Enviando solicitação…';
        try {
          const redirect = new URL(location.pathname, location.origin);
          redirect.searchParams.set('recuperar', '1');
          await bounded(client.auth.resetPasswordForEmail(email.value.trim(), {redirectTo: redirect.href}));
          status.textContent = 'Se a conta puder receber a recuperação, enviaremos um link. Confira também o spam.';
        } catch {
          status.textContent = 'Não foi possível confirmar a solicitação. Aguarde e tente novamente.';
          send.disabled = false;
        }
      };
    }

    function showChallenge() {
      if (app.querySelector('#mfa-challenge')) return;
      const node = panel('Confirme o segundo fator', 'Use o código do seu autenticador principal ou do autenticador de reserva.');
      node.id = 'mfa-challenge';
      const status = notice(node);
      status.textContent = 'Carregando autenticadores…';

      async function load() {
        try {
          const factors = await result(client.auth.mfa.listFactors());
          if (!node.isConnected) return;
          const usable = factors.totp.filter(f => f.status === 'verified');
          if (!usable.length) throw Error('Nenhum autenticador verificado');
          const form = el('form');
          const label = el('label', 'Autenticador');
          label.htmlFor = 'totp-factor';
          const select = el('select');
          select.id = 'totp-factor';
          usable.forEach((factor, i) => {
            const option = el('option', factor.friendly_name || 'Autenticador ' + (i + 1));
            option.value = factor.id;
            select.append(option);
          });
          form.append(label, select);
          const code = codeField(form);
          const confirm = submit(form, 'Confirmar código');
          node.insertBefore(form, status);
          status.textContent = '';
          form.onsubmit = async event => {
            event.preventDefault();
            if (confirm.disabled) return;
            confirm.disabled = true;
            status.textContent = 'Verificando código…';
            try {
              await verify(select.value, code.value);
              if (node.isConnected) onContinue();
            } catch {
              status.textContent = 'Código inválido, expirado ou verificação indisponível. Abra o autenticador e tente novamente.';
              code.value = '';
              code.focus();
            } finally {
              confirm.disabled = false;
            }
          };
        } catch {
          if (!node.isConnected) return;
          status.textContent = 'Não foi possível carregar os autenticadores. Em caso de perda, siga a recuperação com o responsável pela plataforma.';
          node.append(button('Tentar novamente', event => {
            event.currentTarget.remove();
            load();
          }));
        }
      }
      load();
    }

    function showRecovery(userId) {
      const ready = !!userId && userId === recoveryUser && !recoveryClosed;
      const mode = passwordChanged ? 'completed' : ready ? 'ready' : 'invalid';
      if (app.querySelector('#password-recovery')?.dataset.mode === mode) return;
      const node = panel('Redefinir senha');
      node.id = 'password-recovery';
      node.dataset.mode = mode;
      const status = notice(node);
      const goToLogin = () => {
        recoveryClosed = true;
        const url = new URL(location.href);
        url.searchParams.delete('recuperar');
        url.searchParams.delete('code');
        url.hash = '';
        location.replace(url.href);
      };
      if (passwordChanged) {
        node.append(el('p', 'A senha foi atualizada. Encerre as sessões para concluir.'));
        node.append(button('Encerrar sessões', closeSessions, true));
        return;
      }
      if (!ready) {
        node.append(el('p', 'O link de recuperação está inválido ou expirou. Solicite outro e abra-o neste mesmo navegador.'));
        node.append(button('Solicitar outro link', requestPasswordReset), button('Voltar ao login', goToLogin));
        return;
      }
      const form = el('form');
      const password = field(form, 'Nova senha', 'new-password', 'password', 'new-password');
      const confirmation = field(form, 'Confirmar nova senha', 'confirm-password', 'password', 'new-password');
      const save = submit(form, 'Salvar nova senha');
      node.insertBefore(el('p', 'Use 12 ou mais caracteres em uma senha exclusiva para a plataforma.'), status);
      node.insertBefore(form, status);
      form.onsubmit = async event => {
        event.preventDefault();
        if (save.disabled) return;
        if (!validPassword(password.value) || password.value !== confirmation.value) {
          status.textContent = 'As senhas devem coincidir e ter pelo menos 12 caracteres e no máximo 72 bytes.';
          return;
        }
        save.disabled = true;
        try {
          const current = await result(client.auth.getUser());
          if (current.user?.id !== recoveryUser || recoveryClosed || !node.isConnected) throw Error('Sessão alterada');
          const level = await assurance();
          if (level.nextLevel === 'aal2' && level.currentLevel !== 'aal2') throw Error('Segundo fator necessário');
          await result(client.auth.updateUser({password: password.value}));
          passwordChanged = true;
          node.dataset.mode = 'completed';
          form.remove();
          status.textContent = 'Senha atualizada. Encerrando as sessões…';
          await closeSessions();
        } catch (error) {
          status.textContent = error?.code === 'weak_password'
            ? 'A senha não atende às regras de segurança. Escolha outra senha exclusiva.'
            : 'Não foi possível atualizar a senha. Confira o link e tente novamente.';
          save.disabled = false;
        }
      };

      async function closeSessions(event) {
        const trigger = event?.currentTarget;
        if (trigger) trigger.disabled = true;
        try {
          await result(client.auth.signOut({scope: 'global'}));
          goToLogin();
        } catch {
          if (!trigger) node.append(button('Encerrar sessões', closeSessions, true));
          if (trigger) trigger.disabled = false;
          status.textContent = 'A senha foi atualizada. Tente encerrar as sessões novamente.';
        }
      }
    }

    function showAccount(isAdmin) {
      const node = panel('Segurança da conta', 'Cadastre um autenticador de reserva em outro dispositivo e teste o acesso antes de depender dele.');
      node.id = 'account-security';
      node.append(button('Voltar aos estudos', onBack));
      const factorArea = el('section');
      const sessionArea = el('section');
      node.append(factorArea, sessionArea);
      loadFactors();
      loadSessions();

      async function loadFactors() {
        factorArea.removeAttribute('id');
        factorArea.replaceChildren(el('h2', 'Autenticadores'));
        const status = notice(factorArea);
        status.textContent = 'Carregando autenticadores…';
        try {
          const [level, factors] = await Promise.all([assurance(), result(client.auth.mfa.listFactors())]);
          if (!node.isConnected) return;
          const totp = factors.all.filter(f => f.factor_type === 'totp');
          const verified = totp.filter(f => f.status === 'verified');
          status.textContent = verified.length ? verified.length + ' autenticador(es) verificado(s).' : 'O segundo fator é opcional. Você ainda não tem um autenticador verificado.';
          for (const factor of totp) {
            const item = el('div', undefined, 'adminline');
            const pending = factor.status !== 'verified';
            item.append(el('p', (factor.friendly_name || 'Autenticador') + (pending ? ' · Cadastro incompleto' : ' · Verificado')));
            if (pending || (level.currentLevel === 'aal2' && verified.length > (isAdmin ? 2 : 1))) {
              item.append(button(pending ? 'Cancelar cadastro incompleto' : 'Remover autenticador', async event => {
                if (!pending && !window.confirm('Remover este autenticador?')) return;
                const control = event.currentTarget;
                control.disabled = true;
                try {
                  await result(client.auth.mfa.unenroll({factorId: factor.id}));
                  await loadFactors();
                } catch {
                  status.textContent = 'Não foi possível remover o autenticador.';
                  control.disabled = false;
                }
              }));
            }
            factorArea.append(item);
          }
          if (verified.length && level.currentLevel !== 'aal2') {
            status.textContent += ' Entre novamente e confirme o segundo fator para alterar os autenticadores.';
            return;
          }
          const form = el('form');
          const name = field(form, 'Nome do autenticador', 'totp-name', 'text');
          name.maxLength = 40;
          const add = submit(form, 'Adicionar autenticador');
          factorArea.append(form);
          form.onsubmit = async event => {
            event.preventDefault();
            if (add.disabled || !name.value.trim()) return;
            add.disabled = true;
            try {
              const factor = await result(client.auth.mfa.enroll({factorType: 'totp', friendlyName: name.value.trim()}));
              if (node.isConnected) finishEnrollment(factor);
            } catch {
              status.textContent = 'Não foi possível cadastrar. Use um nome diferente ou cancele um cadastro incompleto.';
              add.disabled = false;
            }
          };
        } catch {
          status.textContent = 'Não foi possível listar os autenticadores.';
          factorArea.append(button('Tentar novamente', loadFactors));
        }
      }

      function finishEnrollment(factor) {
        factorArea.id = 'totp-enrollment';
        factorArea.replaceChildren(el('h2', 'Confirme o novo autenticador'));
        const {secret, qr_code: qr} = factor.totp;
        if (typeof qr === 'string' && /^data:image\/svg\+xml;utf-8,/.test(qr)) {
          const image = el('img');
          image.alt = 'QR para configurar o autenticador';
          image.width = 180;
          image.height = 180;
          image.src = qr;
          factorArea.append(image);
        }
        factorArea.append(el('p', 'Se o aplicativo pedir uma chave manual, use a chave abaixo.'), el('code', secret));
        const form = el('form');
        const code = codeField(form);
        const confirm = submit(form, 'Verificar e ativar');
        const cancel = button('Cancelar cadastro', async () => {
          if (confirm.disabled || cancel.disabled) return;
          cancel.disabled = true;
          try {
            await result(client.auth.mfa.unenroll({factorId: factor.id}));
            await loadFactors();
          } catch {
            status.textContent = 'Não foi possível cancelar o cadastro.';
            cancel.disabled = false;
          }
        });
        factorArea.append(form);
        const status = notice(factorArea);
        factorArea.append(cancel);
        form.onsubmit = async event => {
          event.preventDefault();
          if (confirm.disabled || cancel.disabled) return;
          confirm.disabled = true;
          try {
            await verify(factor.id, code.value);
            if (!node.isConnected) return;
            // Ao sair desta etapa, a chave e o código deixam de estar no DOM.
            await Promise.all([loadFactors(), loadSessions()]);
            onContinue();
          } catch {
            status.textContent = 'O código não pôde ser confirmado. Confira o relógio e o código no aplicativo.';
            code.value = '';
            confirm.disabled = false;
          }
        };
      }

      async function loadSessions() {
        sessionArea.replaceChildren(el('h2', 'Minhas sessões na V2'));
        const status = notice(sessionArea);
        status.textContent = 'Carregando sessões…';
        try {
          const sessions = await result(client.rpc('osm_own_sessions'));
          if (!node.isConnected) return;
          status.textContent = sessions.length
            ? 'O encerramento corta o acesso desta sessão à V2. Um novo login continua possível.'
            : 'Nenhuma sessão registrada.';
          for (const session of sessions) {
            const item = el('div', undefined, 'adminline');
            item.append(
              el('strong', session.device || browserDescription(session.user_agent)),
              el('p', 'Login: ' + fmtAccessDate(session.created_at) + ' · Renovação: ' + fmtAccessDate(session.last_refresh), 'small muted')
            );
            if (session.is_current) item.append(el('p', 'Sessão atual', 'small muted'));
            else item.append(button('Encerrar acesso à V2', async event => {
              if (!window.confirm('Encerrar o acesso desta sessão à V2?')) return;
              const control = event.currentTarget;
              control.disabled = true;
              try {
                if (await result(client.rpc('osm_revoke_own_session', {p_session: session.session_id})) !== true) {
                  throw Error('Sessão indisponível');
                }
                await loadSessions();
              } catch {
                status.textContent = 'Não foi possível encerrar o acesso.';
                control.disabled = false;
              }
            }));
            sessionArea.append(item);
          }
        } catch (error) {
          status.textContent = rpcMissing(error)
            ? 'A lista de sessões depende da atualização do servidor.'
            : 'Não foi possível carregar as sessões. Se usou somente a senha, entre novamente com o segundo fator.';
          sessionArea.append(button('Atualizar sessões', loadSessions));
        }
      }
    }

    return {assurance, onAuthEvent, recoveryIntent, requestPasswordReset, showRecovery, showChallenge, showAccount};
  }

  return {create, validPassword, minimumPasswordLength, rpcMissing};
})();
