# Study (começando pelo CFA): Roadmap

> Status: 🟢 concluído · 🟡 em andamento · ⚪ não iniciado
> Última atualização: 06/12/2026 (MVP construído)

---

## Visão

Você sobe PDFs ou slides do CFA e o app:
1. **Divide** o conteúdo em blocos de estudo de 15 a 20 min.
2. **Transforma** cada bloco numa micro-aula, com flashcards e questões no estilo CFA (3 alternativas, A/B/C).
3. **Agenda as revisões** no momento ideal pra cada card não ser esquecido (FSRS).
4. **Prioriza** pelos pesos do exame e pelas suas áreas mais fracas, até a data da prova.

Funciona como app no iPhone: no Safari, Compartilhar → Adicionar à Tela de Início. Funciona offline.

---

## Método de aprendizagem (o que está por trás)

| Técnica | Evidência | Onde entra no app |
|---|---|---|
| **Chunking** (blocos pequenos) | Carga cognitiva (Sweller) | Blocos de ~2.000 palavras ou ~12 slides |
| **Pré-teste** | Pretesting effect: errar antes de ler melhora a retenção | 2 questões antes de cada micro-aula |
| **Prática de recuperação** | Testing effect (Roediger & Karpicke) | Recordação livre + quiz depois da leitura |
| **Repetição espaçada (FSRS)** | Algoritmo mais recente, superior ao SM-2/Anki clássico | Revisões diárias com 4 notas (Errei/Difícil/Bom/Fácil) |
| **Intercalação** | Interleaving melhora a discriminação entre tópicos | A revisão diária mistura as matérias |
| **Elaboração e autoexplicação** | Dunlosky et al. (2013) | Prompts de "por quê?" e explicações nas questões |
| **Simulado cronometrado** | Prática no formato real | ~90 s por questão (ritmo do Level I) |
| **Caderno de erros** | Metacognição | Questões erradas ficam salvas para revisar |

---

## Decisões de arquitetura (já tomadas)

| Decisão | Escolha | Trade-off |
|---|---|---|
| Plataforma | PWA estático (HTML/JS), sem servidor | ✅ Grátis, offline, instalável no iPhone · ❌ Os dados ficam só no aparelho (por isso existe backup manual) |
| Leitura de PDF/PPTX | No próprio aparelho (pdf.js / JSZip) | ✅ Seus arquivos não saem do celular · ❌ PDFs escaneados (imagem) não têm texto extraível |
| Geração dos cards | API do Claude com a **sua chave** | ✅ Qualidade alta · ❌ Custo por uso (estimativa abaixo) |
| Armazenamento | IndexedDB + backup em JSON | O iOS pode apagar dados de sites não instalados. **Instalado na Tela de Início, fica protegido** |
| Idioma do conteúdo gerado | Inglês por padrão (a prova é em inglês), configurável | A interface fica em português |

### Custo estimado da IA (currículo inteiro do Level I, ~3.000 páginas)

| Modelo | Custo aproximado | Uso indicado |
|---|---|---|
| Opus 5.5 (padrão) | ~US$ 60 | Melhor qualidade das questões |
| Sonnet 5.5 | ~US$ 30 | Bom equilíbrio |
| Haiku 5.5 | ~US$ 2 | Barato, qualidade menor nas questões |

> Estimativa grosseira (~2M tokens de entrada, ~3M de saída). Dá pra processar só o que for estudar na semana.

---

## Fases

### Fase 0: Fundação 🟢
- 🟢 Escolha da stack e do método
- 🟢 Bibliotecas baixadas localmente (pdf.js, JSZip, SDK do Claude), para funcionar offline
- 🟢 Estrutura do projeto, ícones e manifest
- 🟢 Repositório privado no GitHub: `caioramos09/cfa-study`

### Fase 1: MVP utilizável 🟢
- 🟢 Upload de PDF, PPTX ou TXT, com escolha da matéria do CFA
- 🟢 Divisão automática em blocos (respeitando quebras de seção, removendo cabeçalhos e rodapés repetidos)
- 🟢 Geração por IA: micro-aula, conceitos-chave, fórmulas, pegadinhas, flashcards, questões A/B/C
- 🟢 Fluxo do bloco: pré-teste → micro-aula → recordação livre → quiz
- 🟢 Revisão diária com FSRS (intercalada)
- 🟢 Tela **Hoje**: revisões pendentes + blocos novos do dia
- 🟢 Configurações: chave da API, modelo, idioma, data da prova
- 🟢 Backup: exportar e importar
- 🟢 PWA: offline e instalável
- 🟢 Publicado: https://caioramos09.github.io/cfa-study/ (abre no iPhone, publicação automática a cada push na main)

### Fase 1.5: Qualquer prova, não só o CFA ⚪ ← *próximo passo*
- ⚪ Cadastro de "Provas/Trilhas": nome, matérias com pesos, formato das questões (nº de alternativas, tempo por questão, tipo de resposta), idioma
- ⚪ CFA L1/L2/L3 vira um modelo pronto; outras provas são criadas do zero ou com a IA sugerindo matérias e pesos a partir do edital
- ⚪ Prompt da IA adaptado a cada prova (estilo das questões, banca, idioma)
- ⚪ Várias provas em paralelo, cada uma com o próprio plano e progresso
- ⚪ Migração automática do que já foi estudado no CFA

### Fase 2: Preparação para a prova 🟡 (adiantada)
- 🟢 Plano automático: data da prova → blocos por dia (fecha tudo 3 semanas antes da prova)
- 🟢 Priorização pelos pesos do exame × cobertura por matéria
- 🟢 Simulado cronometrado (90 s/questão), com resultado por matéria
- 🟢 Caderno de erros
- 🟢 Painel de progresso: cobertura, retenção, acerto, sequência de dias, horas
- ⚪ Priorizar também pela retenção/acerto (hoje é só peso × cobertura)

### Fase 3: Refinos 🟡
- 🟢 Criar cards manualmente (também funciona sem IA)
- ⚪ Editar e excluir cards
- ⚪ Fórmulas com renderização matemática
- ⚪ Lembrete diário (notificação no iOS, PWA instalado)
- ⚪ Modo Level II (item sets / vinhetas) e Level III (respostas dissertativas)

### Fase 4: Opcional / futuro ⚪
- ⚪ Sincronização entre aparelhos (exige backend, que tem custo e complexidade)
- ⚪ OCR para PDFs escaneados

---

## Como foi verificado
Teste automatizado num iPhone 13 simulado (Chromium), com a IA simulada (sem gastar API): upload de PDF de 12 páginas → 3 blocos → geração → pré-teste → aula → recordação → quiz → revisão FSRS → simulado → caderno de erros → progresso. Zero erros no console.
**Ainda não validado:** chamada real à API do Claude (precisa da sua chave) e o Safari real do iPhone.

---

## Publicação (para usar no iPhone)

Opção recomendada: **GitHub Pages** (grátis, ~5 min). Passo a passo virá na entrega da Fase 1.

---

## Histórico

| Data | O que mudou |
|---|---|
| 06/12/2026 | Projeto iniciado. Stack e método definidos. Bibliotecas baixadas. |
| 06/12/2026 | MVP construído e testado. Fase 2 adiantada (simulado, caderno de erros, progresso, plano). |
| 06/12/2026 | Escopo ampliado: o sistema serve para qualquer prova, com o CFA como primeiro caso. Nova Fase 1.5. |
| 06/12/2026 | App no ar no GitHub Pages e aberto no iPhone. |
