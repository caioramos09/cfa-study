# Estudos

PWA de estudo para qualquer prova (CFA Level I/II/III como modelos prontos; outras criadas do zero ou com a IA a partir do edital): envie PDFs ou slides, o app divide em blocos de ~15 min, gera micro-aulas, flashcards e questões no estilo da prova (via API do Claude) e agenda revisões com FSRS.

- Sem servidor: tudo roda no navegador, e os dados ficam no aparelho (IndexedDB).
- A chave da API do Claude é digitada em Ajustes e fica só no aparelho.
- Publicação: qualquer hospedagem estática (GitHub Pages, Hostinger, Netlify). Precisa ser HTTPS.
- Ao publicar uma nova versão, troque `VERSION` em `sw.js`.
- Teste: `OUT_DIR=<pasta> node tests/e2e.js` (Playwright, IA simulada).

Roadmap: [ROADMAP.md](ROADMAP.md)
