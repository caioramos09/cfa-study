# Handoff: app de estudos (versão "do zero")

> Status: **conceito e layout aprovados para discussão. Nada implementado.**
> Origem: aprendizados do app atual (`caioramos09/cfa-study`, em produção no GitHub Pages).
> Protótipo navegável: [`prototipo.html`](prototipo.html) (abra no navegador). Imagens em [`img/`](img/).

![As quatro telas principais](img/00-telas.png)

---

## 1. Ideia do produto

**O app decide o que você estuda hoje.** Abrir o app → um botão "Começar" → uma sessão de ~25 min que mistura revisões no momento ideal, um objetivo novo e questões intercaladas. O objetivo é transformar cada minuto em memória de longo prazo e mostrar, com honestidade, quão perto o aluno está de passar.

**Para quem (a decidir):** candidatos a provas de alto peso. Prova âncora sugerida: CFA® (conhecida pelo time); expansão para concursos e OAB.

---

## 2. Princípios (inegociáveis)

| # | Princípio | O que significa na prática |
|---|---|---|
| 1 | **Sessão, não biblioteca** | A tela inicial é uma sessão pronta. A biblioteca existe, mas é secundária |
| 2 | **Tudo em repetição espaçada** | Cards, questões e dissertativas na mesma fila FSRS. Errou, volta logo; acertou, espaça (reaprendizagem sucessiva) |
| 3 | **Objetivo de aprendizagem como unidade** | O material vira objetivos ("calcular a variação de preço pela duration"). Progresso, prioridade e prontidão são por objetivo |
| 4 | **Variações e confiança** | A mesma ideia volta com números/cenários novos. O aluno marca a confiança antes de responder (calibração) |
| 5 | **Fonte em tudo** | Todo card e questão aponta o trecho de origem; "reportar erro" em um toque |
| 6 | **IA no servidor, app offline** | Conta desde o 1º dia. Geração no servidor, em lotes. O app funciona sem internet e sincroniza depois |

**Base científica:** prática de recuperação e repetição espaçada (as duas técnicas de maior utilidade em Dunlosky et al., 2013), pré-teste, intercalação, feedback com explicação, calibração de confiança.

---

## 3. Telas

Plataforma: PWA (celular primeiro), depois empacotado para lojas. Largura de referência: 390 pt. Navegação inferior com 4 abas: **Hoje · Mapa · Fontes · Simulado**.

### 3.1 Hoje
![Hoje](img/01-hoje.png)

| Elemento | Especificação |
|---|---|
| Contexto | "Seg, 7 dez · CFA Level II · prova em 164 dias". Toque troca de prova |
| Prontidão | Anel com % = chance estimada de aprovação hoje. Calculada por objetivo (domínio × peso) e **calibrada pelos simulados**. Sem simulado: mostrar "faça um simulado para calibrar" |
| Sessão de hoje | Duração estimada + composição (revisões / objetivos novos / questões). Botão primário **Começar** (cor marca-texto). O usuário pode escolher 10/25/45 min |
| Onde perde pontos | 2-3 matérias com pior domínio ponderado pelo peso, barra coral abaixo de 50% |
| Estados | Primeiro uso (sem fontes): convite para adicionar material ou usar prova pronta. Sessão concluída: resumo e "volte amanhã" |

### 3.2 Sessão (questão)
![Sessão](img/02-sessao.png)

| Elemento | Especificação |
|---|---|
| Progresso | "Questão 4 de 21" + matéria + barra |
| Confiança | Antes das alternativas: **Chute / Acho que sei / Certeza**. Obrigatório para liberar a resposta |
| Alternativas | Conforme o formato da prova (3-5 alternativas, certo/errado, item set com caso-base, dissertativa) |
| Fonte | Selo "fonte: Reading 31, p. 214" → abre o trecho |
| Depois de confirmar | Correto/errado, explicação (por que a certa é certa e cada distratora errada), próxima revisão ("volta em 3 dias") e "reportar erro" |
| Regras | Erro com "Certeza" = prioridade máxima na próxima sessão. Itens vistos antes voltam como **variação** gerada pela IA, não a mesma questão |
| Também na sessão | Cards (virar e dar nota: Errei/Difícil/Bom/Fácil), mini-aula de 2-4 frases antes de um objetivo novo, recordação livre com correção da IA |

### 3.3 Mapa de domínio
![Mapa de domínio](img/03-mapa-de-dominio.png)

| Elemento | Especificação |
|---|---|
| Grade | Cada quadrado = 1 objetivo de aprendizagem. Cores: verde forte (domina, retenção ≥ 90%), verde claro (em progresso), cinza (não visto), coral (esquecendo, retenção < 70% ou erros recentes) |
| Por matéria | Cabeçalho com nome + peso na prova |
| Interação | Toque no quadrado → detalhes do objetivo e "revisar só este". Toque na matéria → sessão focada |

### 3.4 Fontes
![Fontes](img/04-fontes.png)

| Elemento | Especificação |
|---|---|
| Adicionar | PDF/PPTX, colar texto, ou **IA** (sem material: a IA planeja e escreve pelo conhecimento consagrado, com aviso) |
| Processamento | No servidor, assíncrono: "Gerando no servidor · pronto em ~4 min · pode fechar o app" com barra. Notificação quando terminar |
| Item pronto | Nome + nº de objetivos, cards e questões |
| Regras | Detectar matéria automaticamente; aviso se o arquivo parecer só sumário; PDF escaneado → OCR (pago em créditos) |

### 3.5 Simulado (não desenhado ainda)
Cronometrado pelo ritmo da prova, sorteio ponderado pelos pesos, correção só no fim, resultado por matéria, alimenta a calibração da prontidão.

---

## 4. Identidade visual (do protótipo)

| Token | Valor | Uso |
|---|---|---|
| `deep` | `#0f3d2e` | Cor dominante (verde-lousa): botões, barras, faixas |
| `hi` | `#e4ff4f` | Marca-texto: ação principal (Começar), destaques, confiança selecionada |
| `coral` | `#ff6b4a` | Erro, "esquecendo" |
| `ok` | `#2fbf71` | Domínio |
| `ink` / `bg` | `#121614` / `#ffffff` (escuro: `#eef2ef` / `#0d1210`) | Texto e fundo |
| `mut` / `line` / `card` | `#5b645f` / `#e3e8e5` / `#f6f8f7` | Texto secundário, divisórias, superfícies |
| Tipografia | **Schibsted Grotesk** 800 (títulos) e 400-600 (texto) | Google Fonts |
| Raios | 12-14 px em cartões e botões; 99 px em chips | |

Tom de voz: direto, encorajador, sem infantilizar. Português do Brasil; termos técnicos da prova no idioma da prova.

---

## 5. Arquitetura

![Arquitetura](img/07-arquitetura.png)

```
App (PWA, offline) ──sync──► API (Hostinger: PHP + MySQL) ──lotes──► Claude (Message Batches)
       ▲                           │  contas (link mágico)                │
       └──── resultados prontos ◄──┴── cron busca resultados ◄────────────┘
                                   └── Pagamento (Mercado Pago / Stripe, webhook)
```

- **Começo:** Hostinger compartilhada (PHP + MySQL + cron). **Depois:** VPS quando o volume ou o limite de execução do PHP pedir.
- **IA:** chave só no servidor; geração por **Message Batches** (≈ metade do custo; não depende do app aberto). Modelo padrão Claude Opus 5.5; Sonnet 5.5 para tarefas leves.
- **Offline:** banco local (IndexedDB) com fila de mudanças; sincronização por registro com carimbo de tempo.

### Modelo de dados (resumo)
| Entidade | Campos principais |
|---|---|
| `users` | id, email, plano, cota_mensal, criado_em |
| `exams` | id, user_id, nome, formato (mcq/tf/itemset/essay), n_alternativas, seg_por_questao, idioma, data_prova, estilo |
| `topics` | id, exam_id, código, nome, peso |
| `sources` | id, exam_id, tipo (pdf/texto/ia), nome, status, páginas |
| `chunks` | id, source_id, texto, página_ini, página_fim |
| `objectives` | id, topic_id, texto, chunk_ids |
| `items` | id, objective_id, tipo (card/mcq/tf/essay), conteúdo JSON, fonte (chunk + página), variante_de |
| `reviews` | id, item_id, user_id, nota, confiança, acertou, ms, ts, estado FSRS |
| `jobs` | id, user_id, tipo, batch_id, status, custo |

### API (esboço)
`POST /auth/link` · `GET /sync?since=` · `POST /sync` · `POST /sources` (upload) · `GET /sources/:id` (status) · `POST /items/:id/report` · `POST /billing/webhook`

---

## 6. Roadmap

![Roadmap](img/08-roadmap.png)

| Fase | Duração | Entregas | Meta para avançar |
|---|---|---|---|
| 0 · Descoberta | 2 sem. | 10 conversas com o público; prova âncora e preço; protótipo navegável | 5 pessoas dizem que pagariam |
| 1 · MVP | 6 sem. | Contas + sync; sessão diária com cards e questões na mesma fila; PDF → objetivos/itens no servidor (lotes); mapa de domínio; fonte em cada item; 1 prova completa | 40% voltam na semana 2 |
| 2 · Beta pago | 4 sem. | Pagamento (Pix/cartão) e limites; variações e confiança; simulado e prontidão; reportar erro; termos e LGPD | 30 assinantes |
| 3 · Crescimento | 8 sem. | Provas prontas revisadas; item set e dissertativa; push; página de vendas; lojas (Capacitor) | Custo de IA < 20% da receita |
| 4 · Escala | 8 sem. | VPS e monitoramento; B2B com cursinhos; OCR | 500 assinantes |

Durações estimadas para uma pessoa construindo com ajuda do Claude.

### O que reaproveitar do app atual
FSRS-4.5, pré-teste e recordação livre, formatos por prova (múltipla escolha, certo/errado, item set, dissertativa com rubrica), KaTeX para fórmulas, provas personalizadas e "Criar com IA" a partir do edital/sumário, "gerar sem material", detecção de matéria, sincronização (`servidor/sync.php`) como ponto de partida, e o teste de ponta a ponta com IA simulada (`tests/e2e.js`).

![Comparação com o app atual](img/06-comparacao.png)

---

## 7. Decisões em aberto

1. **Público âncora:** CFA® (conhecido) ou concursos (mercado maior)?
2. **Evoluir ou reescrever:** levar o app atual nessa direção (mais rápido) ou recomeçar com esta estrutura (mais limpo)?
3. **Preço:** assinatura com cota (ex.: R$ 39-59/mês) ou créditos avulsos?
4. **Nome e domínio:** a marca não pode usar "CFA®" no nome.

## 8. Fora do escopo deste handoff
Telas de Simulado, Configurações, Pagamento e Onboarding (a desenhar); textos jurídicos; plano de marketing.

## 9. Critérios de aceite do MVP (resumo)
- Abrir o app e começar a sessão do dia em **1 toque**.
- Enviar um PDF e fechar o app; receber os itens prontos depois.
- Usar no iPhone e no computador com os mesmos dados.
- Toda questão mostra a fonte; toda resposta mostra a explicação.
- Funciona sem internet durante a sessão.

---
*Marcas: CFA® e Chartered Financial Analyst® são marcas do CFA Institute; este produto não tem vínculo com ele.*
