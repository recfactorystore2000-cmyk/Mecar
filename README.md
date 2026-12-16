# Auto Mecânica José P. Carreira — website

Site de uma página com simulador de revisão e pneus, marcação em 5 passos, contas de cliente, avaliações com aprovação e marcação por WhatsApp.

- **Frontend:** `index.html` (página do produto) e `oficina.html?o=<oficina>` (site e painel de cada oficina), HTML/CSS/JS sem build
- **Base de dados e contas:** Supabase (Postgres + Auth + Realtime)
- **Matrículas:** Supabase Edge Function `plate` → API RegCheck
- **Alojamento:** GitHub Pages (publica automaticamente a cada push para `main`)

Sem `config.js` preenchido, o site funciona em modo demonstração (dados guardados só no browser e matrículas simuladas).

## Pôr online

### 1. Supabase
1. Criar projeto em [supabase.com](https://supabase.com) (região: Europa).
2. **SQL Editor** → colar e executar `supabase/schema.sql`.
3. **Authentication → Sign In / Providers**:
   - Ativar **Email**.
   - Ativar **Allow anonymous sign-ins** (permite marcar sem criar conta).
4. **Authentication → URL Configuration**: em *Site URL* e *Redirect URLs* pôr o endereço do site (ex.: `https://rui-pirez.github.io/oficina-jpcarreira/`).
5. **Settings → API**: copiar *Project URL* e *anon public key* para `config.js`.

### 2. Conta da oficina (administração)
1. No site, criar conta com o email da oficina.
2. No SQL Editor:
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'josepcarreira@iol.pt';
   ```
3. Essa conta passa a ver marcações e a aprovar avaliações em `#oficina` (link "Área da oficina" no rodapé).

### 3. Matrículas reais (opcional)
1. Criar conta RegCheck em [matricula.co.pt](https://www.matricula.co.pt) e obter o username.
2. Com a [Supabase CLI](https://supabase.com/docs/guides/cli):
   ```bash
   supabase login
   supabase link --project-ref <ref-do-projeto>
   supabase secrets set REGCHECK_USER=<username>
   supabase functions deploy plate --no-verify-jwt
   ```
3. Em `config.js`, `plateApi: 'https://<ref>.supabase.co/functions/v1/plate'`.

### 4. GitHub Pages
1. Repositório → **Settings → Pages** → *Source*: **GitHub Actions**.
2. Fazer push para `main`. O workflow `.github/workflows/pages.yml` publica o site.

### 5. Domínio próprio (opcional)
Em **Settings → Pages → Custom domain** (ex.: `oficinajpc.pt`) e criar o registo DNS indicado pelo GitHub. Atualizar depois os URLs no Supabase (passo 1.4).

### 6. Email de confirmação (Resend)
1. Criar conta em [resend.com](https://resend.com), verificar o domínio da oficina e criar uma API key.
2. Segredos e deploy:
   ```bash
   supabase secrets set RESEND_API_KEY=<chave> MAIL_FROM="Oficina José P. Carreira <marcacoes@seudominio.pt>"
   supabase functions deploy send-email --no-verify-jwt
   ```
3. O site chama a função automaticamente:
   - **Marcação recebida** — logo após o cliente confirmar no simulador.
   - **Marcação confirmada** — quando a oficina muda o estado para "Confirmada" no painel.
   Cada email é enviado uma só vez por marcação. Pré-visualização: `email-preview.png`.

## Ainda por fazer
- Morada e horário reais da oficina (rodapé de `oficina.html`).
