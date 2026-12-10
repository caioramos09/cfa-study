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
- `servidor/` (opcional, Hostinger): `api.php` (contas, IA pela chave do servidor, lotes, sincronização) e `sync.php`. Usados hoje pelo app antigo; o app novo ainda não se conecta a eles.

Roadmap: [ROADMAP.md](ROADMAP.md)
