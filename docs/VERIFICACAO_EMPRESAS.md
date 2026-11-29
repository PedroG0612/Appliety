# Verificação de empresas (BrasilAPI + análise manual)

**Princípio:** nenhuma empresa é aprovada automaticamente. A consulta ao CNPJ e o nome do representante no QSA são apenas
**evidências preliminares**; o selo "verificada" só aparece após decisão registrada de um administrador.

Código: `backend/apps/companies/verification.py`, telas `Empresa → Verificação` e `Admin → Verificações`.

## Fluxo

```
Cadastro da empresa
   │  CNPJ normalizado (só dígitos) e validado pelos dígitos verificadores
   ▼
Conta criada (sempre — mesmo se a BrasilAPI estiver fora do ar)
   │  after commit
   ▼
Consulta https://brasilapi.com.br/api/cnpj/v1/{cnpj}   (pelo Django, timeout BRASILAPI_TIMEOUT_SECONDS, cache BRASILAPI_CACHE_HOURS)
   ├─ OK ────────► compara razão social, nome fantasia, município, UF, situação ATIVA
   │               avalia QSA (nome + sobrenome do representante iguais a um sócio, similaridade ≥ 0,6)
   │                 ├─ tudo confere ──────────────► EM_ANALISE   (fila do administrador)
   │                 └─ divergências/QSA ausente ──► PENDENTE     (fila do administrador, com os pontos listados)
   ├─ NOT_FOUND ──► NECESSITA_DOCUMENTOS (pede cartão CNPJ ou contrato social)
   └─ indisponível/erro/timeout ──► PENDENTE (a empresa pode "Consultar novamente"; documentos já podem ser enviados)

Empresa envia documento (privado) ──► EM_ANALISE
Administrador decide (motivo obrigatório): APROVADA | REJEITADA | NECESSITA_DOCUMENTOS
```

Status: `PENDENTE`, `EM_ANALISE`, `APROVADA`, `REJEITADA`, `NECESSITA_DOCUMENTOS`.

## O que é guardado

* `CnpjLookup` — cache da resposta (apenas os campos necessários: razão social, nome fantasia, situação, município, UF, CNAE,
  porte, natureza jurídica e nomes/qualificações do QSA — minimização de dados).
* `CompanyVerification` — status, resultado da API, comparação campo a campo, evidência do QSA e resumo automático.
* `VerificationDocument` — documentos no **bucket privado**; acesso apenas por URL assinada temporária para a empresa dona e
  administradores. Tipo validado pela assinatura do arquivo (PDF/JPEG/PNG).
* `VerificationReview` — histórico imutável: ação, status de/para, **administrador**, **data/hora** e **motivo**.

## Interface administrativa

`Admin → Verificações → empresa`: dados informados, conta e representante, resultado da BrasilAPI com comparação (✓/✗), QSA com o
aviso de evidência preliminar, documentos privados, botões **Aprovar**, **Rejeitar** e **Solicitar documentos** (motivo
obrigatório, enviado à empresa por notificação) e histórico completo. A empresa vê o histórico com "Equipe Appliety" no lugar do
e-mail do administrador.

## Regras adicionais

* Após aprovada, razão social, nome fantasia e CNPJ ficam bloqueados para edição pela empresa.
* Empresas rejeitadas não publicam vagas; podem enviar novos documentos para reabrir a análise.
* Empresas pendentes podem montar o perfil e publicar vagas, mas sem o selo de verificada.
* Empresas de demonstração são marcadas `is_demo`, não consultam a BrasilAPI, usam documentos fictícios ("sem valor legal") e
  exibem o selo "Empresa fictícia de demonstração" — nunca são apresentadas como verificações reais.

## Testes

`apps/companies/tests/test_verification.py`: validação de CNPJ, consulta com sucesso e cache, 404, timeout, erro 500, CNPJ
inválido, QSA exige nome e sobrenome, dados consistentes **não** aprovam, casos inconclusivos e não encontrados, upload de
documento reabre análise, bloqueio de arquivos falsos, acesso restrito ao documento, decisões exigem motivo e ficam registradas,
campos oficiais bloqueados após aprovação, e e-mail do administrador oculto para a empresa.
