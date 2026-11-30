# Sistema híbrido e explicável de matching

O matching recomenda **vagas para candidatos** e **candidatos para vagas** combinando:

1. **Regras estruturadas** — habilidades normalizadas (com sinônimos e tecnologias relacionadas), anos e nível de
   experiência, formação, certificações e preferências declaradas;
2. **Similaridade semântica** — *embeddings* de um modelo multilíngue que entende português, comparados por cosseno;
3. **Pontuação ponderada e normalizada** — seis dimensões com pesos configuráveis, explicadas uma a uma.

Ele é uma **ferramenta de recomendação**: nunca aprova, recusa ou muda o status de candidaturas.

Código: `backend/apps/matching/` (`scoring.py` = funções puras; `features.py` = extração de dados;
`embeddings.py` = modelo; `engine.py` = cálculo, persistência e fila; `signals.py` = invalidação automática).

## 1. Dimensões e pesos

| Dimensão | Chave | Peso inicial | Como é calculada |
|---|---|---:|---|
| Habilidades técnicas | `skills` | 30% | Essenciais × 0,75 + desejáveis × 0,25. Crédito por habilidade: 1,0 se o candidato tem (× fator de nível: básico 0,7, intermediário 0,85, avançado/especialista 1,0, não informado 0,9); 0,5 se tem uma tecnologia **relacionada** (ex.: TypeScript → React); 0 caso contrário. |
| Experiência profissional | `experience` | 20% | 55% relevância dos cargos anteriores (cosseno entre títulos anteriores e o título da vaga) + 45% adequação de senioridade (anos com períodos sobrepostos mesclados × mínimo da vaga ou padrão da senioridade: estágio/júnior 0, pleno 2, sênior 5, especialista 8). |
| Formação e certificações | `education` | 10% | Só se aplica se a vaga pedir nível, área ou certificações. Nível (atende = 1; um abaixo = 0,6; abaixo = 0,2; se só desejável, mínimo 0,6), área (similaridade semântica) e certificações (obrigatórias: proporção atendida; desejáveis: apenas somam). |
| Alinhamento de responsabilidades | `responsibilities` | 15% | Similaridade semântica entre a descrição das experiências do candidato e as responsabilidades da vaga. |
| Preferências do candidato | `preferences` | 15% | Média das checagens **declaradas**: modelo de trabalho (com compatibilidades parciais, ex.: prefere híbrido × vaga remota = 0,8), localização (ignorada em vagas remotas), tipo de contratação, salário (só se pretensão e teto forem informados) e áreas. |
| Alinhamento de carreira | `career` | 10% | Similaridade semântica entre interesses/objetivos/áreas desejadas e título + área + descrição da vaga; se só houver áreas, compara a categoria. |

### Por que esses pesos

São **pesos iniciais de projeto**, não valores validados cientificamente:

* **Habilidades (30%)** são a evidência mais objetiva e verificável de aderência técnica, e as vagas as listam explicitamente.
* **Experiência (20%)** indica a capacidade de aplicar as habilidades, mas não pode dominar (anos ≠ competência) nem penalizar
  quem está começando.
* **Responsabilidades (15%)** captam se o que a pessoa *fez* se parece com o que a vaga pede — complementa habilidades listadas.
* **Preferências (15%)** evitam recomendar vagas que o candidato já disse não querer (modelo, contrato, local), o que reduz
  ruído para os dois lados.
* **Carreira (10%)** e **formação (10%)** refinam o ranking: são relevantes, mas costumam ser menos determinantes e muitas
  vagas não exigem formação específica.

Administradores podem recalibrar em **Admin → Matching** (os pesos são normalizados para somar 1 e todas as recomendações são
recalculadas). A calibração deve usar dados reais: taxa de candidatura/entrevista das recomendações, avaliação de recrutadores e
testes A/B.

## 2. Informação ausente e normalização

Cada dimensão devolve um de três estados:

| Estado | Significado | Efeito |
|---|---|---|
| `evaluated` | Há dados dos dois lados | Entra na média com sua nota (0–1) |
| `insufficient` | O **candidato** não informou o necessário | Não entra na média; reduz a *cobertura* |
| `not_applicable` | A **vaga** não pede esse critério | Não entra na média nem na cobertura |

```
score    = Σ wᵢ·sᵢ / Σ wᵢ                         (i ∈ avaliadas)
coverage = Σ wᵢ (avaliadas) / Σ wᵢ (avaliadas + insuficientes)
rank     = score × (0,7 + 0,3 × coverage)
```

* Ausência de informação **não é incompatibilidade**: um critério não informado é excluído em vez de valer zero.
* Uma incompatibilidade real (ex.: prefere presencial e a vaga é remota) entra como nota baixa.
* A **cobertura** é exibida junto da nota ("calculada com 90% dos critérios aplicáveis") e reduz levemente o *ranking*, para
  que um perfil quase vazio não fique acima de um perfil completo.
* Recomendações só são exibidas com nota ≥ `min_score_to_recommend` (35%) **e** cobertura ≥ `min_coverage_to_recommend` (45%),
  ambos configuráveis. Notificações de nova recomendação exigem *rank* ≥ 0,75 e cobertura ≥ 60%.

Casos especiais:

* Vaga de entrada (estágio/júnior sem mínimo de anos) e candidato sem experiência → experiência = 0,8 (não penaliza quem está começando).
* Vaga sênior e candidato sem experiências cadastradas → `insufficient` (não presumimos que a pessoa não tem experiência).
* Formação opcional não informada → `insufficient`; certificação desejável ausente → não conta.
* Candidato sem nenhuma habilidade cadastrada → `insufficient`; com habilidades, mas sem as da vaga → nota baixa (incompatibilidade real).

## 3. Habilidades: normalização, sinônimos e tecnologias relacionadas

`backend/apps/core/data/skills.json` contém ~100 habilidades curadas com **aliases** (grafias equivalentes) e **relacionadas**.

* Normalização: minúsculas, sem acentos, espaços e pontuação padronizados (`"Node.JS "` → `node.js`).
* Aliases são equivalências exatas: `ReactJS`, `react.js` → **React**; `JS` → **JavaScript**; `postgres` → **PostgreSQL**.
* **Java e JavaScript nunca são confundidos** (o mesmo vale para C/C#/C++ e SQL/NoSQL): só se unem por alias explícito, nunca por
  semelhança de texto.
* Relacionadas dão **crédito parcial** (0,5) e aparecem como "React (via TypeScript)".
* Habilidades fora da taxonomia são guardadas como digitadas (normalizadas) e casam apenas consigo mesmas.

## 4. Modelo semântico

| Item | Valor |
|---|---|
| Modelo | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (configurável em `MATCHING_EMBEDDING_MODEL`) |
| Licença | Apache-2.0 |
| Idiomas | 50+, incluindo português; treinado para paráfrases (frases com mesmo sentido ficam próximas) |
| Dimensão | 384 |
| Tamanho / execução | ~470 MB; roda localmente em CPU via ONNX Runtime (exportação oficial `onnx/model.onnx`; mesmos vetores do `sentence-transformers`, sem PyTorch; sem API paga) |
| Custo | ~10–30 ms por texto curto em CPU comum; os vetores são cacheados no banco |

Alternativas avaliadas: `paraphrase-multilingual-mpnet-base-v2` (mais preciso, ~1,1 GB e ~3× mais lento — viável se houver
recursos); `intfloat/multilingual-e5-small` (bom desempenho, exige prefixos de instrução); modelos via API paga (descartados pelo
requisito de não depender de serviço pago). O MiniLM multilíngue oferece o melhor equilíbrio entre qualidade em português,
licença permissiva e custo para rodar no computador da banca.

Os textos enviados ao modelo **não contêm nome, foto, e-mail ou dados pessoais**: apenas título, sobre, habilidades, descrições de
experiências, área de formação, interesses e objetivos.

A similaridade de cosseno é mapeada linearmente de [0,20; 0,72] para [0; 1] (abaixo de 0,20 = sem relação; acima de 0,72 ≈ paráfrase).

**Fallback:** se o modelo não puder ser carregado (ex.: sem internet na primeira execução), usa-se um vetor TF-IDF de n-gramas de
caracteres com a mesma dimensão. É apenas lexical; cada vetor registra o modelo que o gerou e é recalculado quando o modelo real
fica disponível. O TF-IDF **não** é o motor principal.

## 5. Armazenamento de embeddings (pgvector)

O pgvector 0.8 foi habilitado no Supabase pela migração `matching.0001` (`CREATE EXTENSION vector`).

* `matching_candidateembedding`: vetores do perfil, atividades, carreira e títulos.
* `matching_jobembedding`: vetores do perfil da vaga, responsabilidades, carreira e título.
* Índices **HNSW** (`vector_cosine_ops`) nos vetores de perfil.
* `source_hash` (SHA-256 do texto + nome do modelo) evita recodificar textos que não mudaram.
* Quando há mais de `MATCHING_CANDIDATE_POOL` (300) vagas ou candidatos, o pgvector pré-seleciona os 300 vizinhos mais próximos
  por cosseno e só eles recebem a pontuação completa (`MATCHING_USE_PGVECTOR=true`).

## 6. Arquitetura e atualização automática

Não há botão "Analisar compatibilidade" e nada é recalculado ao abrir uma página.

```
alteração de perfil/habilidade/experiência/formação/certificação ─┐
criação/edição/publicação de vaga ou mudança de requisitos ───────┼─► signals.py ─► MatchingTask (fila no PostgreSQL)
                                                                  │                       │ on_commit
                                                                  │                       ▼
                                                                  │            thread de trabalho no Django
                                                                  │            (ou `manage.py process_matching`)
                                                                  │                       │
                                                                  └──────────────► MatchResult (nota, cobertura, explicação)
                                                                                          │
                                                    páginas apenas leem MatchResult ◄─────┘
```

* A tarefa é **retirada da fila antes** do cálculo; uma alteração feita durante o cálculo gera nova tarefa (sem perda de
  atualização). Falhas voltam para a fila (até 5 tentativas).
* `SELECT … FOR UPDATE SKIP LOCKED` permite rodar vários processadores ao mesmo tempo.
* Vaga encerrada/removida apaga seus resultados; conta suspensa tira o candidato das recomendações.
* Celery/Redis não foram usados: a fila no PostgreSQL + thread atende ao volume do projeto sem infraestrutura extra.
  `process_matching --watch` pode ser usado como processo dedicado.

## 7. Explicabilidade

Cada `MatchResult.breakdown` guarda, por dimensão: rótulo, peso, estado, nota, nível (forte/parcial/fraca), explicação em texto e
detalhes (habilidades atendidas, relacionadas, essenciais e desejáveis faltantes, anos, similaridades). A interface mostra:

* para candidatos: "Por que esta vaga combina com você" no detalhe da vaga e um resumo nos cartões;
* para empresas: "Por que foi recomendado" em cada candidato e na página da candidatura.

## 8. Equidade, privacidade e LGPD

* O modelo de dados **não armazena** gênero, raça, religião, deficiência, idade/data de nascimento ou estado civil; nome, foto e
  e-mail não entram no cálculo. Um teste garante que perfis profissionalmente idênticos com nomes diferentes recebem a mesma nota.
* Possíveis variáveis *proxy* (ex.: instituição de ensino, endereço) não são pontuadas: a formação compara nível e área, e a
  localização só é usada como **preferência declarada** pelo próprio candidato.
* Empresas só veem nas recomendações candidatos que **optaram** por isso (`open_to_recommendations`) e cujo perfil não é privado.
* A nota é informativa: nenhuma candidatura é recusada ou aceita automaticamente; a mudança de status é sempre manual.

## 9. Limitações

* Similaridade semântica **não prova competência**: textos parecidos não garantem habilidade real, e bons profissionais com
  descrições curtas podem ser subestimados (por isso a cobertura é exibida).
* Os pesos e limiares (0,20/0,72, 0,5 para relacionadas, padrões de senioridade) foram definidos por raciocínio de projeto e
  precisam de calibração com dados reais.
* A taxonomia cobre ~100 habilidades; habilidades novas só casam por nome exato até serem curadas.
* O modelo pode refletir vieses dos dados de treino; recomenda-se auditoria periódica dos rankings.
* Jornada de trabalho (horários) não é avaliada porque as vagas não têm esse campo; o tipo de contratação cobre meio período.

## 10. Testes

`apps/matching/tests/test_scoring.py` (funções puras) e `test_engine.py` (integração) cobrem: cada dimensão, pesos, normalização
com informação ausente, sinônimos, Java ≠ JavaScript, crédito parcial, similaridade semântica real em português, ordenação,
explicação, atualização automática por edição de perfil e de vaga, remoção ao encerrar vaga, privacidade nas recomendações para
empresas, ausência de atributos protegidos, notas iguais para perfis iguais, ausência de recálculo ao carregar página e a
condição de corrida de edição durante o cálculo.
