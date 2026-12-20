# Estudos (começando pelo CFA): Roadmap

> Status: 🟢 concluído · 🟡 em andamento · ⚪ não iniciado
> Última atualização: 10/12/2026 (Versão 2.1: geração separada por parte, anotações, "só as que errei")

---

## ⭐ Versão 2: recomeçada do zero (10/12/2026) 🟢

Pedido do usuário: "comece do zero; eu só preciso de i) micro-aulas para lembrar da matéria, ii) aulas maiores e escritas explicando o assunto, iii) simulados, iv) acompanhamento de progresso" e "CFA tem que estar distinto de CFP; são trilhas diferentes".

**O que é o app agora** (raiz do site; o app anterior foi preservado em `/legado/` com todos os dados):
- **Trilhas e cursos**: cada curso pertence a uma trilha (CFA, CFP, …); o seletor do topo agrupa por trilha. Cada curso tem os próprios tópicos, micro-aulas, questões, simulados e progresso: nada se mistura.
- **Modelos prontos**: CFA Level I, II, III (matérias do exame, 3 alternativas, 90 s/questão, conteúdo em inglês) e CFP (Planejar: 6 módulos, 4 alternativas, em português). Ou qualquer curso, com tópicos digitados ou sugeridos pela IA (pelo nome, por um edital, ementa ou sumário em PDF).
- **4 abas**: Micro-aulas · Aulas · Simulados · Progresso. Ajustes na engrenagem.
- **Aula completa** por tópico (1.500–2.500 palavras, seções, sumário clicável, exemplos, fórmulas com KaTeX, pontos-chave, erros comuns), em fonte de leitura. Material de apoio opcional (colar ou enviar PDF/PPTX/TXT); sem material, a IA escreve pelo conhecimento consagrado.
- **Micro-aulas** (6–10 por tópico): revisão por recordação (pergunta → tentar lembrar → resposta + micro-aula → nota). Agendamento FSRS; "Não lembrei" volta na mesma sessão.
- **Simulados**: 5 a 50 questões sorteadas de forma equilibrada entre os tópicos escolhidos, cronômetro pelo ritmo do curso, nota, desempenho por tópico e correção comentada; histórico.
- **Progresso**: domínio estimado do curso (aula lida 20% + memória 40% + simulados 40%, média dos tópicos), aulas lidas, últimos simulados, dias seguidos, gráfico dos simulados e tabela por tópico.
- **Importa do app antigo** os cursos e tópicos (o conteúdo gerado lá não é convertido; gere de novo no app novo).
- **Offline** (service worker `estudos2-v*`, separado do app antigo), backup/importação em JSON.

**Como foi verificado**: `tests/e2e.js` (iPhone simulado, IA simulada): 23 checagens, zero erros no console (importação do app antigo, chave, trilha CFP separada do CFA, geração e leitura da aula com fórmulas e texto escapado, micro-aulas, simulado, progresso, erro de geração, backup, app antigo em `/legado/`, cache offline).
**Não validado**: IA real e Safari real do iPhone. A geração usa 2 chamadas por tópico (aula; micro-aulas + questões); no iPhone, mantenha o app aberto durante a geração (se cair, recomeça sozinho ao voltar).
**Próximos passos possíveis**: ligar o app novo ao servidor (`servidor/api.php`: contas, sincronização e geração em lotes com o app fechado), que já existe e está testado.

### 3.5: tutor socrático por módulo (20/12/2026) 🟢
Etapa 3 das ferramentas (/socratic, /quizme, /teachme).
- Página do módulo → **Tutor**: conversa em tela cheia, **uma pergunta por vez**, começando pelos objetivos que você mais esquece ou ainda não viu.
- Cada resposta recebe veredito (certo · quase · ainda não) e retorno curto; no erro, **dica e nova pergunta** em vez da resposta pronta; errou duas vezes ou "Não sei" → explica e segue.
- **Lacuna confirmada vira objetivo novo no Mapa** (entra como objetivo novo na sessão).
- Encerra quando você domina o módulo (ou ao tocar em Encerrar) com um **resumo** do que dominou e do que revisar; a conversa fica guardada (dá para continuar depois) e conta para a sequência de dias.
- Usa o Sonnet (rápido e barato), pelo servidor quando conectado.
- Verificado: `tests/e2e.js` (61 checagens, zero erros). Não validado com a IA real.

### 3.4: "Reportar erro" e regras que mudam com o tempo (19/12/2026) 🟢
Decisão: o conteúdo é gerado pela IA (sem depender de uploads); o risco maior são números e regras que mudam (sobretudo legislação brasileira no CFP).
- Toda geração escreve o ano de referência ("vigente em 2025") nesses pontos e não afirma número incerto; objetivos e questões vêm marcados (`dated`) e mostram **"⚠ regra que muda com o tempo: confira a vigente"**.
- **⚑ Reportar erro** em objetivos (lista do módulo, revisão) e questões (sessão, correção do simulado): o aluno diz o que está errado; a IA (modelo principal) confere e **corrige o item ali mesmo**, mantendo o histórico de revisão, ou explica por que já estava certo. Também dá para **remover** o item.
- Verificado: `tests/e2e.js` (57 checagens, zero erros). Não validado com a IA real.

### 3.3: revisão rápida e guia de estudos (19/12/2026) 🟢
Etapa 2 das ferramentas (/doubtkiller, /onepage, /cheatsheet, /studyguide, /questionpredictor).
- Página do módulo → **Revisão rápida**, cada item gerado sob demanda pela fila (servidor quando conectado):
  - **Dúvidas mais comuns** (6-10 perguntas como o aluno faria, com resposta);
  - **Resumo de 1 página** (blocos, fórmulas, pegadinhas, exemplo), com **Imprimir / PDF**;
  - **Questões mais prováveis** (8-10, com o motivo de cada uma); somam-se às questões do módulo (gerar as questões normais de novo não apaga as prováveis, e vice-versa).
- **Guia de estudos do curso** (Fontes → Guia): todos os resumos na ordem do curso, com o peso de cada módulo, um módulo por página na impressão; botão para gerar os resumos que faltam.
- **Simulado**: distribuição "como a prova (pelos pesos)" e filtro "só as mais prováveis".
- Verificado: `tests/e2e.js` (53 checagens, zero erros). Não validado com a IA real.

### 3.2: "Explicar de outro jeito" (19/12/2026) 🟢
Etapa 1 das ferramentas inspiradas em comandos de estudo (/eli5, /analogy, /firstprinciples, /expert, /storymode).
- Em toda questão respondida na sessão, na correção do simulado e em toda revisão de objetivo (depois de mostrar a resposta): botões **Simples · Com analogia · Do zero · Nível prova · Em história**.
- Explicação curta (80-220 palavras) daquele item; quando a resposta foi errada, explica por que a alternativa escolhida engana.
- Usa o **Sonnet** (mais barato; Haiku se esse for o modelo escolhido), pelo servidor quando conectado.
- Fica **guardada no item** (✓ no botão): tocar de novo não chama a IA; sincroniza com o outro aparelho.
- Próximas etapas: 2) dúvidas comuns, resumo de 1 página, guia de estudos para imprimir e simulado "mais prováveis"; 3) tutor socrático por módulo.
- Verificado: `tests/e2e.js` (47 checagens, zero erros).

### 3.1: mais fiel ao visual do protótipo (14/12/2026) 🟢
- Coluna estreita também no Mac (520 px), abas só com texto, sem barra no topo nas 4 abas (curso e engrenagem na linha da data do Hoje), cartões sem borda e mais arredondados, sessão sem nada além da fila.

### 3.0: app no formato do protótipo de handoff (13/12/2026) 🟢
Pedido do usuário: "o app não tá nada parecido com o que você prometeu" → seguir o protótipo (Hoje · Mapa · Fontes · Simulado), decisões por minha conta.
- **Hoje**: data, curso e dias até a prova · **Prontidão** (chance estimada de aprovação: acerto por módulo ponderado pelo peso da prova, comparado à nota de corte, com a incerteza pelo nº de respostas; só aparece com 10+ respostas) · **Sessão de hoje** com um botão (revisões vencidas + objetivos novos + questões mistas dos módulos que mais tiram pontos) · **Onde você mais perde pontos** · meta do dia, sequência e conquistas numa linha.
- **Sessão**: fila única; questão pede a **confiança** antes (Chute / Acho que sei / Certeza) e destaca erro com certeza; **fonte** de cada item; alternativas **embaralhadas** (também nos simulados) para não decorar a posição do gabarito; objetivo novo é lido e volta como pergunta no fim; **pausar** e continuar.
- **Mapa de domínio**: um bloco por módulo com o **peso** (CFA: ponto médio das faixas oficiais; outros: iguais, editáveis no módulo); cada quadrado é um objetivo (novo · aprendendo · domina · esquecendo, pela memória FSRS); tocar revisa só aquele objetivo; link para o progresso detalhado e conquistas.
- **Fontes**: adicionar PDF, texto ou "IA sem material" a um módulo (existente ou novo) → objetivos, questões e aula (nessa ordem), no servidor quando conectado.
- Saíram a aba Trilha, as estrelas e o álbum (o Mapa cumpre esse papel). Ficaram aula completa, anotações e desafio na página do módulo.
- A IA passa a devolver a fonte de cada objetivo e questão (ex.: "Reading 31, p. 214"), sem inventar páginas.
- Pendente do protótipo: variações de questões geradas pela IA (hoje: alternativas embaralhadas) e várias fontes por módulo (hoje: uma; gerar de novo substitui).
- Verificado: `tests/e2e.js` (44 checagens, zero erros) e `tests/servidor-smoke.mjs` (22). Não validado no iPhone real nem com a IA real.

### 2.3: trilha gamificada (10/12/2026) 🟢
Decisões do usuário: tom discreto (animação só nas conquistas), módulos livres, meta de 20 revisões/dia.
- **Meta do dia** (anel 0/20) e **sequência de dias** 🔥 na aba Micro-aulas e no fim de cada sessão.
- **Revisão em cartas**: cada micro-aula é uma carta com a cor do módulo e um nível que sobe com a memória (FSRS): Nova → Bronze (revisada) → Prata (memória de 7+ dias) → Ouro (30+ dias). **Combo** de "Lembrei" seguidos.
- **Trilha** (aba que era Progresso): estações por módulo com 3 estrelas (todas revisadas · memória ≥ 80% · **desafio do módulo** ≥ 70%), contagem de cartas por nível e atalhos (Revisar, Álbum, Desafio). O progresso detalhado continua abaixo.
- **Desafio do módulo**: mini-simulado de até 10 questões só daquele módulo, cronometrado.
- **Álbum** de cartas por módulo.
- **14 conquistas** calculadas do histórico (nada novo a guardar); as novas aparecem no fim da sessão.
- A recompensa vem da memória e dos acertos, não do volume de cliques.
- Verificado: `tests/e2e.js` (44 checagens, zero erros). Não validado no iPhone real.

### 2.2: servidor pessoal no VPS (10/12/2026) 🟡 código pronto; falta instalar no VPS
- `servidor/estudos.mjs` (Node 22, sem dependências) roda num contêiner ao lado do painel-mesa, atrás do Traefik, em `https://<servidor>/estudos`. Instalação/atualização: `curl -fsSL https://caioramos09.github.io/cfa-study/servidor/instalar.sh | bash` (lê rede, entrada e certificado do Traefik a partir do contêiner do painel-mesa).
- Acesso por **código de acesso** (gerado no servidor, mostrado no fim da instalação); login por e-mail descartado (o VPS não tem serviço de e-mail).
- **Chave da API** enviada uma vez pelo app e guardada só no servidor.
- **Geração no servidor**: o app envia o pedido montado; o servidor executa e guarda o resultado. Cada tarefa tem id fixo: se o app fechar no meio, ao voltar ele só busca o resultado (sem gerar nem pagar de novo).
- **Sincronização**: retrato completo dos dados com versão; baixa ao abrir/voltar, envia 8 s depois de mudanças e ao sair; se os dois aparelhos mudaram, pergunta qual manter. "Apagar tudo" desconecta antes, para não apagar a cópia do servidor.
- Verificado: `tests/servidor-smoke.mjs` (22 checagens) e `tests/e2e.js` (36 checagens, servidor real + IA simulada + dois aparelhos, recarregar no meio da geração). Não validado: instalação no VPS e IA real.

### 2.1: cada parte gerada separadamente (10/12/2026) 🟢
- Em cada tópico/módulo: **Aula completa**, **Micro-aulas** e **Questões** são geradas de forma independente (um pedido à IA por parte; cada uma com "Gerar", "Gerar de novo" e "Ler/Revisar/Simulado"), mais "Gerar o que falta".
- Na lista de Aulas: chips do que cada tópico já tem e botões "gerar para todos os tópicos que faltam" por tipo (ex.: só micro-aulas de todos os módulos, para quem já estudou e quer revisar).
- Micro-aulas pensadas para **revisão** (8–14 por tópico), não dependem da aula; se a aula existir, usam os pontos-chave dela.
- **Minhas anotações** por tópico (salva sozinho) e página com todas as anotações do curso (`#/notas`).
- Simulados: **"Só as que errei da última vez"**.
- Leitura da aula movida para `#/ler/<id>`; a página do tópico virou o painel dele.
- Verificado: `tests/e2e.js` com 31 checagens, zero erros no console. Não validado: IA real no iPhone.

---

## Histórico da versão 1 (app anterior, hoje em `/legado/`)

## Visão

Você sobe PDFs ou slides do CFA e o app:
1. **Divide** o conteúdo em blocos de estudo de 15 a 20 min.
2. **Transforma** cada bloco numa micro-aula, com flashcards e questões no formato da prova (CFA: 3 alternativas; também certo/errado, item set e dissertativa).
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
| **Simulado cronometrado** | Prática no formato real | Tempo por questão definido em cada prova (CFA: ~90 s) |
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
- 🟢 Fluxo do bloco: introdução → pré-teste → micro-aula → recordação livre → relembre → quiz
- 🟢 Revisão diária com FSRS (intercalada)
- 🟢 Tela **Hoje**: revisões pendentes + blocos novos do dia
- 🟢 Configurações: chave da API, modelo, idioma, data da prova
- 🟢 Backup: exportar e importar
- 🟢 PWA: offline e instalável
- 🟢 Publicado: https://caioramos09.github.io/cfa-study/ (abre no iPhone, publicação automática a cada push na main)

### Fase 1.5: Qualquer prova, não só o CFA 🟢
- 🟢 Cadastro de Provas: nome, matérias com pesos, formato (2 a 5 alternativas ou certo/errado), segundos por questão, idioma, data, blocos/dia e campo "estilo/banca/observações" que vai para a IA
- 🟢 CFA Level I/II/III como modelos prontos; "Prova personalizada" do zero; "Criar com IA" (envia ou cola o edital, ou o sumário de um livro; a IA sugere nome, matérias/capítulos, pesos e formato, você revisa)
- 🟢 Prompt e schema da IA montados a partir da prova (CFA continua com o prompt original, idêntico)
- 🟢 Várias provas em paralelo: seletor no topo de Hoje e em Ajustes; Biblioteca, Hoje, Simulado e Progresso filtram pela prova ativa; revisão "só esta prova" (padrão) ou "todas"
- 🟢 Migração automática: dados antigos viram a prova "CFA Level <nível>" com as configurações anteriores (inclusive backups antigos importados)
- 🟢 Marca do app: "Estudos" (o repositório continua `cfa-study`, porque o endereço do Pages depende dele)

### Fase 2: Preparação para a prova 🟢
- 🟢 Plano automático: data da prova → blocos por dia (fecha tudo 3 semanas antes da prova)
- 🟢 Priorização pelos pesos do exame × cobertura por matéria
- 🟢 Simulado cronometrado (90 s/questão), com resultado por matéria
- 🟢 Caderno de erros
- 🟢 Painel de progresso: cobertura, retenção, acerto, sequência de dias, horas
- 🟢 Priorização: peso × (1 − cobertura) × fraqueza (retenção FSRS + acerto da matéria), com o motivo da sugestão na tela Hoje

### Fase 3: Refinos 🟢
- 🟢 Criar cards manualmente (também funciona sem IA)
- 🟢 Gerar sem material: a IA planeja N blocos de uma matéria (do básico ao avançado) e escreve cada um pelo conhecimento consagrado do assunto, com aviso para conferir em fontes. Para temas amplos (ex.: compêndio de trivium e quadrivium)
- 🟢 Colar texto na Biblioteca (sem arquivo), com um texto de exemplo do CFA Level II (Free Cash Flow Valuation) para testar sem material
- 🟢 Editar e excluir cards (inclusive os da IA) e excluir questões ruins, na tela do bloco
- 🟢 Fórmulas com renderização matemática (KaTeX local, offline; a IA manda LaTeX e o texto puro fica de reserva)
- 🟢 Lembrete diário via Calendário: botão em Ajustes gera um .ics com evento diário recorrente e alerta no horário escolhido (notificação push de verdade fica na Fase 4, porque exige servidor)
- 🟢 Formatos extras por prova: item set (caso-base + 3 a 6 questões, padrão do CFA Level II) e dissertativa corrigida pela IA com resposta-modelo e rubrica (padrão do CFA Level III)

### Fase 4: Opcional / futuro ⚪ (não executada: depende de decisão sua)
Pela diretriz de uso pessoal e sem backend, nada aqui foi feito. O que cada item exigiria:

| Item | O que exige | Custo aproximado | Trade-off |
|---|---|---|---|
| ~~Sincronização entre aparelhos~~ 🟢 **Feita (07/12/2026), a pedido do usuário** | Um arquivo PHP no servidor do usuário (Hostinger: `servidor/sync.php`) guarda o backup inteiro, protegido por senha | Já pago (Hostinger do usuário) | ✅ iPhone e Mac com os mesmos dados · ❌ Os dados (sem a chave da API) ficam também no servidor do usuário; conflito resolvido por escolha (não mescla card a card) |
| Notificação push de verdade | Servidor que guarda a "inscrição" Web Push do aparelho e dispara no horário (ex.: Cloudflare Worker com agendamento + chaves VAPID). No iOS só funciona com o app na Tela de Início (iOS 16.4+) | US$ 0 no plano grátis do Cloudflare | ✅ Lembrete com o nº de revisões do dia · ❌ Servidor e chaves para manter. **Hoje:** evento recorrente no Calendário (.ics), sem servidor |
| OCR para PDFs escaneados | (a) Mandar as páginas como imagem para o Claude (visão), que extrai o texto; ou (b) Tesseract.js no aparelho, sem servidor | (a) ~US$ 0,01-0,03 por página com Sonnet (um livro de 300 páginas: ~US$ 3-9); (b) grátis | (a) ✅ Ótima qualidade, inclusive tabelas e fórmulas · ❌ Custo por página e envio das imagens · (b) ✅ Grátis e offline · ❌ ~10 MB a mais no app, lento no iPhone, erra mais em fórmulas |

---

## Visão comercial: vender o app ⚪ (planejamento; nada executado)

> Hoje o app é pessoal: cada aparelho guarda os próprios dados e usa a chave da API do próprio usuário. Para vender, três coisas mudam de natureza:
> 1. **A IA passa a rodar num servidor nosso.** Cliente não vai criar conta na Anthropic; a chave fica no servidor e o custo entra no preço.
> 2. **Contas e dados na nuvem viram obrigatórios** (login, sincronização, recuperar acesso).
> 3. **Cobrança, termos e suporte.**
>
> Bônus: com a IA no servidor, a geração usa a **API de lotes da Anthropic** (metade do preço) e **não precisa do app aberto**, o que resolve de vez o problema do iPhone.
> Hospedagem: **Hostinger** por enquanto (PHP + MySQL + cron já inclusos). Migrar para VPS só quando o volume pedir.

### Fase 5: Fundação comercial (antes de cobrar) 🟡
| # | Item | Por quê | Esforço |
|---|---|---|---|
| 5.1 | **Hospedagem na Hostinger com domínio próprio + HTTPS**, publicação automática pelo Git (GitHub → Hostinger) | Endereço profissional; app, servidor e sync no mesmo domínio | Baixo (já preparado: `servidor/sync.php`, Git do hPanel) |
| 5.2 | 🟢 **Contas de usuário** (feito: código de 6 dígitos por e-mail, mais simples que link mágico num app instalado): login por e-mail com link mágico (sem senha), sessão no navegador | Cada cliente com seus dados, em qualquer aparelho | Médio |
| 5.3 | 🟡 **Banco de dados** (feito com SQLite no próprio servidor, sem criar banco; sincronização por conta já funciona. Falta mesclar item a item): dados por usuário, sincronização automática, mesclagem por item (não só "qual versão manter") | Sem perda de dados entre iPhone/Mac | Médio-alto |
| 5.4 | 🟢 **IA pelo servidor (proxy PHP)** (feito: ponte com a chave no servidor e streaming; com conta, os blocos vão em lote ao servidor, a metade do preço, e ficam prontos com o app fechado): a chave fica no servidor; geração via API de lotes + cron para buscar resultados; o app só envia o pedido e recebe pronto | Cliente não precisa de chave; ~50% mais barato; funciona com o app fechado | Médio-alto |
| 5.5 | 🟡 **Medição e limites de uso** (feito: 300 pedidos/dia por conta, administrador sem limite; falta por plano) por usuário (blocos/mês, correções de dissertativa, "Criar com IA") | Controlar custo de IA, base dos planos | Médio |
| 5.6 | **Monitoramento de erros** (registro no servidor + alerta por e-mail) e **backup diário do banco** | Saber dos problemas antes do cliente; não perder dados | Baixo |
| 5.7 | **Jurídico/LGPD**: termos de uso, política de privacidade, exclusão de conta e dados, aviso de que o material enviado é responsabilidade do usuário | Obrigatório para vender no Brasil | Baixo (texto) + revisão de advogado |
| 5.8 | **Marca**: nome próprio, logo, ícones. Uso de "CFA®" só descritivo ("preparação para o exame CFA®") com aviso de que não há vínculo com o CFA Institute; nada de conteúdo oficial do currículo | Evitar problema de marca registrada e direitos autorais | Baixo |

### Fase 6: Monetização ⚪
| # | Item | Notas |
|---|---|---|
| 6.1 | **Planos**: grátis limitado (ex.: 1 prova, 5 blocos/mês) + assinatura mensal/anual com cota de blocos; pacote avulso de créditos | Custo de IA por bloco: ~US$ 0,02-0,04 com lotes (Opus) ou menos com Sonnet. Ex.: R$ 39-59/mês com 60-100 blocos dá margem confortável |
| 6.2 | **Pagamento**: Mercado Pago ou Stripe (cartão e Pix), assinatura recorrente, webhook liberando o plano | Mercado Pago é mais simples no Brasil; Stripe se for vender fora |
| 6.3 | **Período de teste** (7 dias) e cupom | Conversão |
| 6.4 | **Painel do administrador**: usuários, planos, uso de IA, custo × receita por mês | Saber se o negócio fecha a conta |
| 6.5 | **Nota fiscal** (MEI/ME + emissor automático) | Exigência legal ao vender |

### Fase 7: Produto que vale a assinatura ⚪
| # | Item | Notas |
|---|---|---|
| 7.1 | **Ciência do aprendizado no estado da arte**: questões também em repetição espaçada (reaprendizagem sucessiva), variações de questões para não decorar gabarito, confiança antes de responder (calibração), correção da recordação livre pela IA, parâmetros do FSRS personalizados | Os maiores ganhos reais de retenção (ver avaliação de 06/12) |
| 7.2 | **Biblioteca de provas prontas**: modelos (CFA I/II/III, OAB, concursos comuns, ENEM, idiomas), com matérias e pesos revisados | Reduz o atrito do primeiro uso |
| 7.3 | **Onboarding guiado** (escolher prova → primeiro bloco em 2 minutos) e conteúdo de exemplo por prova | Primeira impressão define a assinatura |
| 7.4 | **Revisão de qualidade do conteúdo gerado**: botão "reportar erro" em card/questão, regeneração com correção | Confiança no material |
| 7.5 | **Acessibilidade e textos** (leitores de tela, contraste, tamanhos), interface em inglês/espanhol | Mercado maior |
| 7.6 | **Métricas de produto** (sem dados pessoais): ativação, retenção semanal, blocos estudados | Decidir o que melhorar |

### Fase 8: Distribuição e escala ⚪
| # | Item | Notas |
|---|---|---|
| 8.1 | **Página de vendas** (landing) com demonstração, preços e depoimentos | No mesmo domínio da Hostinger |
| 8.2 | **Notificações push de verdade** (o servidor já vai existir) | Lembrete diário com o nº de revisões |
| 8.3 | **App Store / Google Play** empacotando o PWA (Capacitor) | Apple fica com 15-30% das vendas dentro do app; dá para vender só pelo site |
| 8.4 | **OCR** de PDFs escaneados pela IA (cobrado em créditos) | Muitos materiais de concurso são escaneados |
| 8.5 | **Suporte**: e-mail/WhatsApp, central de ajuda, status do serviço | |
| 8.6 | **Migrar para VPS** (Hostinger VPS ou similar) quando houver centenas de usuários ativos ou a hospedagem compartilhada limitar | Mais controle e desempenho; custo ~R$ 30-80/mês |

### Custos mensais estimados (começo)
| Item | Custo |
|---|---|
| Hostinger (plano atual) + domínio | já pago / ~R$ 40-60/ano o domínio |
| IA (Anthropic, com lotes) | ~US$ 0,02-0,04 por bloco gerado; correção de dissertativa ~US$ 0,01 |
| Pagamentos | Mercado Pago/Stripe: ~4-5% por transação (Pix menos) |
| E-mail transacional (link mágico) | grátis até alguns milhares/mês (ex.: Brevo, Resend) |

### Ordem recomendada
1. **5.1 → 5.4 → 5.2 → 5.3** (hospedar, IA no servidor, contas, dados): é o que torna o app vendável.
2. **5.5 + 6.1 + 6.2** (limites, planos, pagamento): começar a cobrar com um grupo pequeno (beta pago).
3. **5.7/5.8** antes de abrir ao público.
4. **Fase 7** guiada pelo uso dos primeiros clientes.

### Riscos e decisões pendentes
- **Diretriz atual "uso pessoal, sem backend"** deixa de valer quando a Fase 5 começar (decisão sua).
- **Marca CFA®**: não usar no nome do produto; usar só de forma descritiva, com aviso.
- **Direitos autorais**: o app não distribui material de terceiros; o usuário envia o que tem direito de usar (nos termos).
- **Custo de IA sem controle** é o maior risco financeiro: limites (5.5) precisam estar prontos antes de cobrar.
- **Hostinger compartilhada**: tempo máximo de execução de PHP e limites de recursos; por isso a IA vai por lotes + cron, não por conexão longa.

---

## Decisões

**Diretriz geral:** o app é para uso pessoal. Tudo simples: sem backend, sem contas, sem complexidade pensando em outros usuários. Ela desempata as escolhas abaixo.

**Exceção (07/12/2026, decisão do usuário):** sincronização entre aparelhos usando o servidor que ele já tem (Hostinger), com um único arquivo PHP. Continua sem contas, sem banco e sem servidor nosso.

### Fase 1.5
| Decisão | Escolha |
|---|---|
| Instalação nova (sem dados) | Abre a tela "Qual é a sua prova?" em vez de criar o CFA automaticamente |
| Editor de matérias | Uma linha por matéria, `CÓDIGO \| Nome \| Peso` (ou `Nome \| Peso`, código gerado). Simples no celular |
| Certo/errado | Salvo como questão de 2 opções ("Certo"/"Errado"), sem letras; reaproveita todo o fluxo existente |
| Idiomas do conteúdo | Inglês, português e espanhol. No CFA, "português" mantém os termos técnicos em inglês, como antes |
| Sequência de dias (🔥) | Continua global (hábito de estudo); o resto do Progresso é por prova |
| Excluir prova | Apaga também materiais, cards, questões e histórico dela (com confirmação) |
| Identificador do backup | Continua `app: "cfa-study"` (formato interno), `version: 2`; aceita `version: 1` |

### Fases 2 e 3
| Decisão | Escolha |
|---|---|
| Edição de cards | Dentro do bloco, seção "Cards" (antes "Meus cards"). Editar mantém o histórico FSRS do card; excluir questão vale também para o fluxo em andamento |
| Fórmulas | KaTeX 0.16 copiado para `vendor/katex` (só fontes woff2, que o Safari usa). Blocos antigos, sem LaTeX, continuam em texto |
| Item set | Pré-teste com 2 questões soltas (mostrando o caso); no quiz, as do mesmo caso ficam juntas. No simulado cada questão mostra seu caso |
| Dissertativa | Formato "múltipla escolha + dissertativas": o bloco gera as objetivas de sempre e 1 ou 2 dissertativas. Elas ficam fora do simulado e do caderno de erros; nota ≥ 70% conta como acerto. Dá para ver a resposta-modelo sem gastar IA |
| Provas CFA II/III já criadas | Continuam como estavam (múltipla escolha). Os modelos novos já vêm com item set / dissertativa; para mudar uma prova existente, edite o formato |
| Lembrete | O iOS só entrega notificação de PWA por Web Push, que exige servidor. Pela diretriz (sem backend), o lembrete é um evento recorrente no Calendário (.ics, horário local, alerta na hora) |
| Texto de exemplo | Escrito para o app (não é cópia do currículo oficial), em `exemplos/`. O botão só aparece em provas CFA |
| Arquivo no "Criar com IA" | De PDFs, lê só as 40 primeiras páginas (onde fica o sumário de um livro) e mostra o texto para conferir antes de enviar à IA |
| Gerar sem material | A IA primeiro planeja os blocos (título + escopo, 1/3/5/8) e depois gera cada um com o mesmo prompt da prova, trocando o texto-fonte por uma instrução: visões consagradas, citar a tradição/autor quando houver debate, não inventar citações nem referências. O bloco mostra o aviso "gerado sem material" |
| Biblioteca (UX) | "Adicionar conteúdo" em 2 passos: matéria + três cartões grandes (Enviar arquivo, Colar texto, Gerar com IA). Hoje, com a prova vazia, mostra os dois caminhos. Enviar um arquivo que parece sumário pede confirmação e sugere "Gerar com IA" |
| Mini-aula antes das questões | A IA gera uma introdução curta (contexto e motivação, sem entregar as respostas) mostrada antes do pré-teste, com os objetivos do bloco; antes do quiz, um "relembre" com 3 pontos do essencial. Blocos antigos mostram só os objetivos |
| Erro de conexão | A mensagem mostra o detalhe técnico. Blocos interrompidos por conexão são gerados de novo sozinhos quando o app volta para a tela ou a internet volta (até 3 vezes) |
| Primeira abertura do app instalado | O app da Tela de Início guarda dados separado do Safari, então abre vazio. A tela "Qual é a sua prova?" não marca aba, as outras abas avisam "primeiro escolha ou crie uma prova" e há um botão para importar o backup do Safari |
| Diagnóstico da API | Botão em Ajustes com 5 chamadas mínimas (simples, streaming, fallbacks, JSON, schema da prova ativa), menos de US$ 0,01. Mostra a etapa que falha com o erro bruto e copia o resultado |
| Lembrete de backup | Ajustes mostra a data do último backup; Hoje avisa quando há estudo novo e o último backup tem 7 dias ou mais |
| Excluir durante a geração | A geração confere se o bloco ainda existe antes de salvar, então não recria bloco nem cards |
| Barra de progresso | Estimada pelos caracteres recebidos no streaming ÷ tamanho típico de um bloco do formato; trava em 97% até a IA terminar. Mostra "bloco X de Y" no topo de Hoje e da Biblioteca, uma barra fina no bloco e a barra dentro do bloco. Atualiza só a barra (sem redesenhar a tela) |
| Atualização do app | O service worker confere sempre com o servidor (sem usar a cópia de 10 min do GitHub Pages), procura versão nova ao voltar para o app e recarrega sozinho quando ela é ativada, exceto no meio de estudo, quiz, simulado ou edição de prova. Ajustes mostra a versão |
| Diagnóstico de quedas | O erro de conexão diz após quantos segundos caiu e quantos caracteres já tinham chegado. Ajustes tem "Teste de geração completa" (geração real, ~US$ 0,05) |
| Sincronização | `servidor/sync.php` (Hostinger) guarda o backup inteiro com senha. Publicação recomendada: Git da Hostinger na pasta `estudos` (app e sync no mesmo domínio). Senha definida no primeiro uso pelo próprio app (guardada só como hash em `dados/senha.php`; para trocar, apagar esse arquivo). Risco aceito: quem sincronizar primeiro define a senha, então sincronize logo depois de publicar. O app baixa ao abrir/voltar se a nuvem mudou e envia 15 s depois de mudanças (e ao sair). Se os dois lados mudaram, pergunta qual manter. Chave da API, senha e endereço nunca saem do aparelho |
| Matéria do upload | Padrão "Detectar pelo conteúdo de cada bloco" (procura o nome da matéria no título e no texto; senão, mantém a do bloco anterior). Dentro do bloco dá para trocar a matéria (atualiza cards e questões) |
| Fila presa | Blocos "na fila" com a geração parada ganham o botão Gerar; aviso quando falta a chave da API naquele app/navegador (cada um guarda a sua) |
| Questões na repetição espaçada | Toda questão respondida fora do pré-teste é agendada pelo FSRS. Nota: errou 1; acertou chutando 2; achando que sabia 3; com certeza 4. Questões não respondidas do bloco entram em 2 dias. Na revisão, a confiança é marcada antes de responder; errar com certeza vai para o topo da próxima sessão |
| Sessão de hoje e prontidão | Hoje abre com um botão "Começar": revisões vencidas (cards + questões) e depois o bloco novo do dia. Prontidão = soma ponderada pelo peso de (cobertura do material da matéria × desempenho); se houver simulado nos últimos 30 dias, média 50/50 com o resultado dele. "Onde você mais perde pontos" mostra até 2 matérias abaixo de 70% |
| Mapa de domínio | Em Progresso, um quadrado por bloco (o app ainda não modela objetivos de aprendizagem): verde ≥ 90%, verde claro ≥ 70%, coral < 70%, cinza não estudado. Domínio = média da retenção FSRS dos cards/questões já revisados e do acerto nas questões. Toque abre o bloco |
| Correção da recordação livre | Botão "Corrigir com IA" no passo de recordação: a IA compara com o essencial e os conceitos-chave do bloco e devolve o que lembrou, o que faltou e os erros (effort low, ~1 centavo). O resultado fica no histórico (tipo recall) |
| Identidade visual | Do handoff "do zero": verde-lousa #0f3d2e (dominante), marca-texto #e4ff4f (ação principal), coral #ff6b4a (erro), fonte Schibsted Grotesk embutida em `vendor/fonts` (funciona offline) |
| Decisões do handoff tomadas sem consulta (pedido do usuário) | Evoluir o app atual (não reescrever); CFA como prova âncora; nome "Estudos" por enquanto. Pendentes por dependerem da Hostinger: contas, IA no servidor (lotes) e pagamento |
| Fonte e reportar erro | Cards e questões mostram a fonte (material e páginas do bloco). "Reportar erro" (com observação opcional) manda o item e o texto do bloco para a IA, que corrige ou confirma; a correção substitui o conteúdo e mantém o histórico FSRS |
| Variações de questões | Ao responder uma questão na revisão, a IA prepara em segundo plano uma variação (mesma ideia, outros números/nomes/cenário, gabarito em outra posição) para a próxima vez. Só múltipla escolha e item set; certo/errado fica de fora. Sem chave ou sem internet, volta a original |
| Objetivos de aprendizagem | Os LOS de cada bloco são os objetivos. A geração passa a marcar em cada card e questão o objetivo que testa ("lo" = índice no LOS) e a cobrir todos os objetivos. O mapa de domínio mostra um quadrado por objetivo; blocos antigos (sem essa ligação) continuam com um quadrado por bloco. Prioridade e prontidão seguem por matéria |
| Servidor (Fase 5) | `servidor/api.php` + SQLite (`dados/app.sqlite`), sem criar banco. Configurado no primeiro uso pelo próprio app (chave da Anthropic e e-mail do administrador; quem configurar primeiro manda, então configure logo depois de publicar). Contas por código de 6 dígitos por e-mail (PHP mail()). A IA passa por `api.php/anthropic/v1/...` com a chave do servidor; o app usa o mesmo SDK, só troca o endereço. Limite: 300 pedidos/dia por conta. Sincronização por conta substitui o sync.php |
| Geração em lotes | Com conta, a fila envia todos os blocos pendentes num lote (Message Batches, custom_id = id do bloco) pela ponte do servidor; o bloco fica ☁️. O app confere ao abrir, ao voltar e a cada minuto (ou em "Verificar agora") e salva os prontos. Sem conta, continua gerando um por vez no aparelho. Lote não usa a troca automática de modelo (fallbacks) |
| Revisão de UX (09/12) | Ajustes: só o essencial à vista (Conta, Prova, IA, Lembrete, Dados); diagnóstico, testes, sync.php, instalação e apagar ficam em "Avançado". Biblioteca: "＋ Adicionar conteúdo" recolhível (aberto se a biblioteca estiver vazia). Bloco: matéria, cards, questões e "Gerar de novo" juntos em "Gerenciar bloco". Hoje: seletor de prova compacto, contagens em etiqueta, "Próximos blocos". Progresso: matérias sem material recolhidas. Títulos em caixa normal; ícones desenhados na barra inferior |
| Fraqueza da matéria | Média da retenção FSRS e do acerto em questões (sem pré-teste). Vai de 1 (domina) a 2 (não lembra); matéria sem dados conta 1,5 |

## Como foi verificado
Teste automatizado (`tests/e2e.js`) num iPhone 13 simulado (Chromium), com a IA simulada (sem gastar API). Rodado a cada item publicado; última execução: tudo passou, zero erros no console.
- **Migração:** banco da versão 1 com dados e configurações (Level II) → prova "CFA Level II" com data, blocos/dia e idioma antigos; todos os registros ganham a prova.
- **Fluxo CFA:** upload de PDF → blocos → geração → pré-teste → aula → recordação → quiz → revisão FSRS → simulado (90 s/questão) → caderno de erros → progresso. Modelo, fallbacks, beta e effort mantidos. Prompts do CFA Level I, das provas genéricas e de certo/errado conferidos como iguais aos anteriores (exceto o pedido de LaTeX nas fórmulas).
- **Provas:** personalizada com 4 alternativas; certo/errado criada com "Criar com IA"; troca de prova ativa; revisão "só esta prova" × "todas"; filtros da Biblioteca e do Progresso.
- **Fase 2:** motivo da sugestão em Hoje ("Matéria fraca: acerto 50%").
- **Fase 3:** editar e excluir card, excluir questão; fórmula LaTeX renderizada pelo KaTeX e fórmula inválida em texto puro; item set com caso-base (CFA II); dissertativa (CFA III) com rascunho preservado, resposta-modelo sem IA e correção pela IA com nota por critério; dissertativas fora do simulado; lembrete .ics diário com alerta.
- **Segurança e dados:** texto da IA e do usuário com HTML exibido escapado; backup v2 (com provas, sem a chave), importação de backup v1 e v2; service worker instala com o KaTeX no cache (offline); instalação nova abre a escolha da prova.

**Ainda não validado:** chamadas reais à API do Claude (qualidade das questões, dos item sets, da correção das dissertativas e da sugestão de matérias a partir de um edital real), o Safari real do iPhone (abrir o .ics no Calendário, fontes do KaTeX) e a atualização do app já instalado (troca do service worker).

## Para o usuário testar (no iPhone)
1. **Atualização:** abra o app instalado. Se não aparecer o seletor de prova no topo de Hoje, feche e abra de novo (o service worker novo precisa de um ciclo). Confira se seus materiais e revisões continuam lá.
2. **Prova ativa:** troque de prova no topo de Hoje e veja Biblioteca, Simulado e Progresso mudarem. Em Ajustes → Prova ativa → "Editar prova", confira matérias, data e formato.
3. **Criar com IA:** em "Nova prova" → "Criar com IA", cole um edital real e revise o que a IA sugerir (gasta poucos centavos).
4. **Gerar um bloco** com a sua chave e conferir: fórmulas desenhadas (não em texto), e as questões no formato da prova.
5. **Item set / dissertativa:** crie uma prova a partir do modelo CFA Level II ou III (ou edite o formato da sua) e gere um bloco. Na dissertativa, escreva uma resposta e toque em "Corrigir com IA".
6. **Lembrete:** Ajustes → Lembrete diário → escolha o horário → "Adicionar lembrete ao calendário". Deve abrir o Calendário com a opção de adicionar. Se abrir só uma tela de download, toque no arquivo e escolha Calendário.
7. **Editar cards:** dentro de um bloco estudado, abra "Cards" e "Questões" e teste editar/excluir.
8. **Backup:** exporte um backup e guarde no iCloud Drive.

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
| 06/12/2026 | Fase 1.5 concluída: provas configuráveis (modelos CFA, personalizada, criada com IA), várias provas em paralelo, migração automática, app renomeado para "Estudos". |
| 06/12/2026 | Fase 2 concluída: blocos novos priorizados também pela fraqueza na matéria, com o motivo na tela Hoje. |
| 06/12/2026 | Editar e excluir cards e excluir questões, na tela do bloco. |
| 06/12/2026 | Fórmulas renderizadas com KaTeX (offline), com texto puro de reserva. |
| 06/12/2026 | Novos formatos de questão por prova: item set (CFA II) e dissertativa corrigida pela IA (CFA III). |
| 06/12/2026 | Lembrete diário via Calendário (.ics). Fase 3 concluída. |
| 06/12/2026 | Fase 4 avaliada e documentada (não executada: exige backend/custo). Roadmap com o que testar no iPhone. |
| 06/12/2026 | Biblioteca: colar texto + texto de exemplo do CFA Level II para testar sem material. |
| 06/12/2026 | "Criar com IA" aceita arquivo (PDF/PPTX/TXT) e sumário de livro (capítulos viram matérias, peso pelas páginas). |
| 06/12/2026 | Gerar sem material: a IA planeja e escreve blocos de uma matéria a partir do conhecimento geral do assunto. |
| 06/12/2026 | UX da Biblioteca: três opções claras (arquivo, colar, IA), próximo passo na tela Hoje e aviso ao enviar um sumário. |
| 06/12/2026 | Introdução (mini-aula) antes do pré-teste e "relembre" antes do quiz. Erro de conexão com detalhe e nova tentativa automática. API conferida num Chromium real (CORS ok, chave falsa → 401). |
| 06/12/2026 | Correção: app recém-instalado parecia preso em Ajustes (era a tela de escolher prova, sem explicação). Agora explica e permite importar o backup do Safari. |
| 06/12/2026 | Itens críticos: diagnóstico da API em Ajustes, lembrete e data do último backup, e excluir material durante a geração não deixa mais cards órfãos. |
| 06/12/2026 | Barra de progresso da geração (bloco X de Y, porcentagem estimada) em Hoje, Biblioteca e no bloco. |
| 07/12/2026 | Diagnóstico no iPhone do usuário: chave, CORS, streaming, fallbacks e schema OK; a falha ("Load failed") é só na geração longa. Erro agora mostra tempo e caracteres recebidos; teste de geração completa em Ajustes; app se atualiza sozinho e mostra a versão. |
| 07/12/2026 | Sincronização entre aparelhos via Hostinger (sync.php + Ajustes → Sincronização). No Mac, a geração longa funciona (o problema era o iPhone cortar a conexão). |
| 07/12/2026 | Matéria detectada pelo conteúdo no upload e editável no bloco; blocos presos na fila ganham botão e aviso de chave ausente. |
| 07/12/2026 | Roadmap comercial (Fases 5 a 8): hospedagem, contas, IA no servidor com lotes, cobrança, LGPD/marca, qualidade e distribuição. Só planejamento. |
| 07/12/2026 | Hostinger simplificada: publicar pelo Git do hPanel (sem Terminal); senha da sincronização definida no primeiro uso; endereço do sync já preenchido quando o app roda na Hostinger. |
| 08/12/2026 | Execução do handoff "do zero" (evoluindo o app atual): questões na repetição espaçada com confiança antes de responder. |
| 08/12/2026 | Tela Hoje: "Sessão de hoje" com um botão (revisões → bloco novo), prontidão estimada e calibrada pelo simulado, e onde se perdem mais pontos. |
| 08/12/2026 | Progresso: mapa de domínio (um quadrado por bloco, colorido pelo domínio; toque abre o bloco). |
| 08/12/2026 | Recordação livre corrigida pela IA (lembrou, faltou, erros). |
| 08/12/2026 | Nova identidade visual (verde-lousa, marca-texto, Schibsted Grotesk offline). |
| 08/12/2026 | Fonte em cada card e questão; "reportar erro" com correção pela IA. |
| 08/12/2026 | Variações de questões preparadas em segundo plano para a revisão seguinte. |
| 08/12/2026 | Objetivos de aprendizagem: cada card e questão ligado ao seu LOS; mapa de domínio por objetivo. |
| 09/12/2026 | Fase 5 iniciada: servidor com contas por código no e-mail, IA pela chave do servidor (ninguém precisa de chave no aparelho), limite diário e sincronização por conta. Testado com servidor PHP local e IA simulada. |
| 09/12/2026 | Geração em lotes pelo servidor: com conta, os blocos geram com o app fechado e pela metade do preço. |
| 09/12/2026 | Revisão de UX: Ajustes enxuto com "Avançado", Biblioteca e bloco com recolhíveis, Hoje e Progresso mais limpos, ícones desenhados. |
