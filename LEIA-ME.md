# Escala do Departamento Infantil · Peniel Kids

Site da escala das tias do Departamento Infantil da IBN Peniel (Berilo/MG).
Funciona sem login. Tudo o que for alterado fica salvo para qualquer pessoa com o link.

- **Hospedagem:** Netlify, que publica automaticamente a partir deste repositório do GitHub.
- **Dados:** ficam no Netlify Blobs, no armazenamento "escala-infantil". O site faz uma cópia de segurança por dia.
- **Arquivos do site:** pasta `public/`.
- **Servidor:** `netlify/functions/escala.mjs`. As regras ficam em `public/regras.js`, que é usado pelo site e pelo servidor.
- **Teste local:** `npm ci && npm i --no-save tmp-promise && node dev.mjs`, depois abra http://localhost:8889
