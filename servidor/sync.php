<?php
// Sincronização do app Estudos entre aparelhos.
// Guarda uma cópia (backup JSON) dos dados do app, protegida por senha.
//
// INSTALAÇÃO MAIS SIMPLES (Hostinger → Avançado → GIT): publique o repositório na pasta "estudos".
// O app fica em https://SEU-DOMINIO/estudos/ e este arquivo em https://SEU-DOMINIO/estudos/servidor/sync.php.
//
// SENHA: na primeira sincronização, a senha digitada no app (16+ caracteres) passa a ser a senha deste servidor
// (fica guardada só como hash em dados/senha.php). Sincronize logo depois de publicar.
// Para trocar a senha: apague dados/senha.php no Gerenciador de Arquivos e sincronize de novo com a nova.
// (Opcional) Em vez disso, pode fixar a senha na constante SENHA abaixo.
//
// Os dados ficam em dados/ (acesso direto bloqueado por .htaccess; a pasta não vai para o Git).

const SENHA = 'TROQUE-POR-UMA-SENHA-LONGA';
const ORIGEM = 'https://caioramos09.github.io'; // app no GitHub Pages (o app servido no mesmo domínio não precisa)
const LIMITE_MB = 60;

$dir = __DIR__ . '/dados';
$arquivo = $dir . '/backup.json';
$versao = $dir . '/versao.txt';
$senhaArq = $dir . '/senha.php';

header('Access-Control-Allow-Origin: ' . ORIGEM);
header('Access-Control-Allow-Headers: Content-Type, X-Sync-Token, X-Base-Version');
header('Access-Control-Allow-Methods: GET, PUT, OPTIONS');
header('Access-Control-Expose-Headers: X-Version');
header('Access-Control-Max-Age: 86400');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function responder($codigo, $dados) {
  http_response_code($codigo);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode($dados);
  exit;
}

if (!is_dir($dir)) mkdir($dir, 0700, true);
if (!is_file($dir . '/.htaccess')) file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");

$token = $_SERVER['HTTP_X_SYNC_TOKEN'] ?? '';
if (SENHA !== 'TROQUE-POR-UMA-SENHA-LONGA') {
  $ok = strlen(SENHA) >= 16 && hash_equals(SENHA, $token);
} elseif (is_file($senhaArq)) {
  $ok = password_verify($token, include $senhaArq);
} else {
  // Primeiro uso: a senha enviada pelo app vira a senha do servidor.
  if (strlen($token) < 16) responder(401, ['erro' => 'Defina uma senha com 16 caracteres ou mais.']);
  file_put_contents($senhaArq, "<?php return " . var_export(password_hash($token, PASSWORD_DEFAULT), true) . ";\n", LOCK_EX);
  $ok = true;
}
if (!$ok) { usleep(500000); responder(401, ['erro' => 'Senha errada.']); }

$atual = is_file($versao) ? trim(file_get_contents($versao)) : '';

// GET ?meta=1 → só a versão (leve, para conferir se há novidade). GET → backup completo.
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  if (isset($_GET['meta'])) responder(200, ['version' => $atual]);
  if (!is_file($arquivo)) responder(404, ['erro' => 'Nada salvo ainda.', 'version' => '']);
  header('Content-Type: application/json; charset=utf-8');
  header('X-Version: ' . $atual);
  readfile($arquivo);
  exit;
}

// PUT → salva o backup. X-Base-Version precisa ser a versão que o aparelho conhece (evita sobrescrever dados mais novos).
if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
  $corpo = file_get_contents('php://input');
  if (strlen($corpo) > LIMITE_MB * 1048576) responder(413, ['erro' => 'Backup grande demais.']);
  $dados = json_decode($corpo, true);
  if (!is_array($dados) || ($dados['app'] ?? '') !== 'cfa-study' || empty($dados['syncedAt'])) responder(400, ['erro' => 'Backup inválido.']);
  $base = $_SERVER['HTTP_X_BASE_VERSION'] ?? '';
  $forcar = isset($_GET['force']);
  if (!$forcar && $atual !== '' && $base !== $atual) responder(409, ['erro' => 'A nuvem tem dados mais novos.', 'version' => $atual]);
  $nova = (string) $dados['syncedAt'];
  $tmp = $arquivo . '.tmp';
  if (file_put_contents($tmp, $corpo, LOCK_EX) === false || !rename($tmp, $arquivo)) responder(500, ['erro' => 'Não consegui gravar.']);
  file_put_contents($versao, $nova, LOCK_EX);
  responder(200, ['version' => $nova]);
}

responder(405, ['erro' => 'Método não permitido.']);
