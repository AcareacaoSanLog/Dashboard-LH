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

## Observacao sobre Supabase

O login ja esta preparado para Supabase Auth no arquivo `supabase-config.js`.

Antes de publicar, troque `coloque-o-email-geral-aqui@empresa.com` pelo email geral que sera usado pela equipe.

Depois, no Supabase:

1. Abra `Authentication > Users`.
2. Crie um usuario com esse mesmo email geral.
3. Defina uma senha para esse usuario.
4. A equipe usara esse email e senha para entrar no dashboard.

Por enquanto, o Supabase esta sendo usado apenas para login. Os dados da LH continuam salvos no navegador de quem importou. Para salvar a LH online e compartilhar os mesmos dados entre usuarios, sera necessario criar as tabelas e politicas RLS no Supabase.
