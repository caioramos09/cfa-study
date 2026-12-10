# Estudos

App de estudos (PWA, sem build) para provas e cursos, organizado em **trilhas** (ex.: CFA, CFP) e **cursos** (ex.: CFA Level I, II, III). Em cada tópico, a IA (Claude) gera:

1. **Aula completa**: texto longo para ler, com sumário, exemplos e fórmulas.
2. **Micro-aulas**: ideias curtas para lembrar, revisadas com repetição espaçada (pergunta → resposta → "Não lembrei / Com esforço / Lembrei").
3. **Questões** para os **simulados** cronometrados, com correção comentada.
4. **Progresso** por tópico: aula lida, memória das micro-aulas e acerto nos simulados.

Cada parte (aula, micro-aulas, questões) é gerada separadamente, por tópico ou para todos os tópicos de uma vez. Cada tópico tem também **Minhas anotações**.

- Endereço: https://caioramos09.github.io/cfa-study/ (o app antigo continua em `/legado/`).
- Dados no aparelho (IndexedDB). Backup em Ajustes (engrenagem). A chave da API do Claude fica só no aparelho.
- Modelos prontos: CFA Level I, II, III e CFP (Planejar). Também dá para criar qualquer curso e pedir à IA os tópicos (a partir do nome, de um edital ou de um sumário).
- Ao publicar uma versão nova, troque `VERSION` em `sw.js`.
- Teste: `OUT_DIR=<pasta> node tests/e2e.js` (Playwright, IA simulada).
- `servidor/estudos.mjs` (opcional, VPS com Docker + Traefik): sincroniza iPhone e Mac e gera conteúdo com o app fechado. Instalar/atualizar no VPS: `curl -fsSL https://caioramos09.github.io/cfa-study/servidor/instalar.sh | bash`; no app, Ajustes → Servidor. Teste: `node tests/servidor-smoke.mjs`.
- `servidor/api.php` e `sync.php`: versões antigas (hospedagem PHP), usadas só pelo app em `/legado/`.

Roadmap: [ROADMAP.md](ROADMAP.md)
