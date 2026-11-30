# Histórico de versões

## Não lançado

- Matching: o modelo `paraphrase-multilingual-MiniLM-L12-v2` passa a rodar via ONNX Runtime (exportação oficial do modelo)
  em vez de `sentence-transformers` + PyTorch. Os vetores são os mesmos (diferença máxima ~1e-7) e os embeddings já salvos
  continuam válidos; o ambiente do backend cai de ~1,2 GB para algumas centenas de MB.
- Configurações: quando o `DATABASE_URL` usa a porta 6543 (pooler de transação do Supabase), desativa prepared statements e
  cursores do lado do servidor.

## v1.0.0 — Code Freeze (29/11/2026)

Versão estável entregue. A partir dela o código está congelado: apenas correções de erros, publicadas como `v1.0.x`.

### Funcionalidades
- Contas de candidato, empresa e administrador; confirmação de e-mail, redefinição de senha e limite de tentativas.
- Perfil completo do candidato (habilidades, experiências, formação, certificações, idiomas, currículo, preferências).
- Verificação de empresas por CNPJ (BrasilAPI e QSA) com aprovação manual.
- Vagas: criação, publicação, busca com filtros (inclusive faixa salarial), vagas salvas e recomendadas.
- Candidaturas com etapas, histórico e retirada; painel de recrutamento.
- Matching híbrido e explicável em seis dimensões, recalculado automaticamente.
- Rede profissional: feed, curtidas, comentários, conexões, mensagens e notificações com preferências por categoria.
- Painel administrativo com moderação, ajuste do matching, auditoria e relatórios PDF/Excel.
- Interface responsiva baseada nos protótipos do Figma, com tema claro e escuro.

### Correções antes do congelamento
- O servidor de desenvolvimento fechava conexões tarde demais e esgotava o pool do Supabase.
- Recálculo do matching perdia alterações feitas durante o cálculo (condição de corrida).
- Perfis quase vazios recebiam notas de compatibilidade enganosamente altas.
- Limite de tentativas não era aplicado em algumas rotas.

### Verificação
- Testes do backend (pytest) e do frontend (Vitest) aprovados; build de produção, checagem de tipos e
  `check_supabase` sem erros. Detalhes em `docs/Documentacao_Tecnica_Appliety_v1.0.0.pdf` e `docs/evidencias/`.
