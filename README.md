# Estudos

App de estudos (PWA, sem build) para provas, organizado em **trilhas** (CFA, CFP…) e cursos, com 4 abas:

1. **Hoje**: prontidão (chance estimada de aprovação), a sessão do dia em um botão e onde você mais perde pontos.
2. **Mapa**: domínio por módulo (com o peso na prova); cada quadrado é um objetivo, colorido pela memória.
3. **Fontes**: PDF, texto ou só a IA viram objetivos (micro-aulas), questões e a aula completa do módulo.
4. **Simulado**: simulados cronometrados, "só as que errei" e desafio por módulo.

A sessão mistura revisões (repetição espaçada FSRS), objetivos novos e questões (com a pergunta de confiança antes e a fonte de cada item).

- Endereço: https://caioramos09.github.io/cfa-study/ (o app antigo continua em `/legado/`).
- Dados no aparelho (IndexedDB). Backup em Ajustes (engrenagem). A chave da API do Claude fica só no aparelho.
- Modelos prontos: CFA Level I, II, III e CFP (Planejar). Também dá para criar qualquer curso e pedir à IA os tópicos (a partir do nome, de um edital ou de um sumário).
- Ao publicar uma versão nova, troque `VERSION` em `sw.js`.
- Teste: `OUT_DIR=<pasta> node tests/e2e.js` (Playwright, IA simulada).
- `servidor/estudos.mjs` (opcional, VPS com Docker + Traefik): sincroniza iPhone e Mac e gera conteúdo com o app fechado. Instalar/atualizar no VPS: `curl -fsSL https://caioramos09.github.io/cfa-study/servidor/instalar.sh | bash`; no app, Ajustes → Servidor. Teste: `node tests/servidor-smoke.mjs`.
- `servidor/api.php` e `sync.php`: versões antigas (hospedagem PHP), usadas só pelo app em `/legado/`.

Roadmap: [ROADMAP.md](ROADMAP.md)
