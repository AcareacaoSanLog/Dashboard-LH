# Dashboard LH TXF - GitHub Pages

Esta pasta esta pronta para subir em um repositorio GitHub Pages.

## Como publicar

1. Crie um repositorio no GitHub, por exemplo `dashboard-lh-txf`.
2. Envie todos os arquivos desta pasta para a raiz do repositorio.
3. No GitHub, abra `Settings > Pages`.
4. Em `Build and deployment`, selecione:
   - Source: `Deploy from a branch`
   - Branch: `main`
   - Folder: `/root`
5. Salve e aguarde o link do GitHub Pages.

## Arquivo inicial

O arquivo principal e `index.html`.

## Supabase

Este pacote deve usar um projeto Supabase separado do PNR.

Projeto esperado: `Dashboard LH TXF`.

### 1. Configurar o banco

No Supabase do projeto `Dashboard LH TXF`, abra `SQL Editor` e rode:

`supabase-dashboard-lh-schema.sql`

Esse script cria:

- `dashboard_allowed_users`
- `dashboard_state`
- RLS
- funcao `save_dashboard_state` para salvamento com merge seguro

### 2. Validar seguranca

Depois rode no `SQL Editor`:

`supabase-dashboard-lh-qa.sql`

O resultado esperado:

- `allowed_select` retorna `visible_rows = 1`
- `allowed_rpc` retorna `ok = true`
- `denied_select` retorna `visible_rows = 0`

### 3. Criar o usuario geral

No Supabase, abra `Authentication > Users` e crie o usuario:

`torrede.controle_txf@sanlog.com`

Defina uma senha forte. A equipe usara esse email/senha para entrar.

### 4. Configurar a URL e chave publica

No arquivo `supabase-config.js`, preencha:

- `url`: Project URL do Supabase `Dashboard LH TXF`
- `key`: chave publica publishable do mesmo projeto

Nao use URL/chave do projeto PNR.

### Salvamento em nuvem

Com `enableCloudState: true`, o dashboard salva no Supabase:

- LH importada
- tratativas
- avarias
- CEPs manuais
- historico

Se a nuvem falhar, o dashboard tenta preservar um backup local no navegador e mostra erro na barra de status.
