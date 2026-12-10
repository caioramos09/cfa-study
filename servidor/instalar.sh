#!/usr/bin/env bash
# Instala (ou atualiza) o servidor do Estudos no VPS com Docker + Traefik. Rodar como root:
#   curl -fsSL https://caioramos09.github.io/cfa-study/servidor/instalar.sh | bash
# Não mexe nos outros contêineres (ex.: painel-mesa, projeto de espanhol): nome, pasta e endereço são exclusivos (cfa-study).
# Endereço final: https://<este servidor>/cfa-study
set -euo pipefail

DIR=/opt/cfa-study
NOME=cfa-study
FONTE=https://caioramos09.github.io/cfa-study/servidor/estudos.mjs
HOST=${ESTUDOS_HOST:-$(hostname -f)}
REF=${ESTUDOS_REF:-painel-mesa-painel-1}   # contêiner já publicado pelo Traefik, usado como modelo

case "$HOST" in *.*) ;; *) echo "Defina o endereço: ESTUDOS_HOST=seu.dominio bash instalar.sh"; exit 1;; esac
command -v docker >/dev/null || { echo "Docker não encontrado."; exit 1; }
docker inspect "$REF" >/dev/null 2>&1 || { echo "Não achei o contêiner $REF para copiar a configuração do Traefik."; exit 1; }

# Rede, entrada HTTPS e emissor de certificado iguais aos do contêiner de referência.
REDE=$(docker inspect "$REF" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' | awk '{print $1}')
LABELS=$(docker inspect "$REF" --format '{{range $k,$v := .Config.Labels}}{{$k}}={{$v}}{{"\n"}}{{end}}')
ENTRADA=$(echo "$LABELS" | grep -E '^traefik\.http\.routers\.[^.]+\.entrypoints=' | head -1 | cut -d= -f2- | cut -d, -f1)
EMISSOR=$(echo "$LABELS" | grep -E '^traefik\.http\.routers\.[^.]+\.tls\.certresolver=' | head -1 | cut -d= -f2-)
[ -n "$REDE" ] && [ -n "$ENTRADA" ] || { echo "Não consegui ler a configuração do Traefik. Rótulos encontrados:"; echo "$LABELS" | grep -i traefik; exit 1; }
echo "Rede: $REDE · entrada: $ENTRADA · certificado: ${EMISSOR:-(padrão)} · endereço: https://$HOST/cfa-study"

mkdir -p "$DIR/data"
curl -fsSL "$FONTE?$(date +%s)" -o "$DIR/estudos.mjs.novo"
node_check=$(head -c 200 "$DIR/estudos.mjs.novo" | grep -c 'Servidor do Estudos' || true)
[ "$node_check" = "1" ] || { echo "Download do servidor falhou."; exit 1; }
mv "$DIR/estudos.mjs.novo" "$DIR/estudos.mjs"

TLS="--label traefik.http.routers.$NOME.tls=true"
[ -n "$EMISSOR" ] && TLS="$TLS --label traefik.http.routers.$NOME.tls.certresolver=$EMISSOR"

docker rm -f "$NOME" >/dev/null 2>&1 || true
# shellcheck disable=SC2086
docker run -d --name "$NOME" --restart unless-stopped --network "$REDE" \
  -v "$DIR/data:/data" -v "$DIR/estudos.mjs:/app/estudos.mjs:ro" \
  --label traefik.enable=true \
  --label "traefik.docker.network=$REDE" \
  --label "traefik.http.routers.$NOME.rule=Host(\`$HOST\`) && PathPrefix(\`/cfa-study\`)" \
  --label "traefik.http.routers.$NOME.entrypoints=$ENTRADA" \
  $TLS \
  --label "traefik.http.services.$NOME.loadbalancer.server.port=8080" \
  node:22-alpine node /app/estudos.mjs >/dev/null

for i in $(seq 1 30); do
  if curl -fsS "https://$HOST/cfa-study/status" 2>/dev/null | grep -q '"ok":true'; then break; fi
  sleep 2
done
echo
if curl -fsS "https://$HOST/cfa-study/status" 2>/dev/null | grep -q '"ok":true'; then echo "✅ Servidor no ar: https://$HOST/cfa-study"; else echo "⚠️  O contêiner subiu, mas https://$HOST/cfa-study ainda não respondeu (o certificado pode levar 1-2 minutos). Logs: docker logs $NOME"; fi
echo "Código de acesso (digite no app, em Ajustes → Servidor):"
docker logs "$NOME" 2>&1 | grep -o 'código de acesso: .*' | tail -1 | cut -d' ' -f4
