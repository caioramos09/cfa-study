<?php
// API do app Estudos (um arquivo, banco SQLite em dados/):
//  - configuração no primeiro uso (chave da Anthropic e e-mail do administrador, pelo próprio app);
//  - contas por código enviado ao e-mail (sem senha);
//  - ponte para a API da Anthropic: a chave fica só no servidor; limite diário por conta;
//  - sincronização dos dados por conta.
// Rotas (PATH_INFO): /status, /setup, /auth/code, /auth/verify, /me, /auth/logout, /sync, /anthropic/v1/...
declare(strict_types=1);

const DIR = __DIR__ . '/dados';
const ORIGENS = ['https://caioramos09.github.io'];      // app no GitHub Pages; o próprio domínio não precisa
const MODELOS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const MAX_TOKENS = 32000;
const LIMITE_DIA = 300;                                   // pedidos à IA por dia por conta (administrador: sem limite)

$origem = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origem, ORIGENS, true) || ($cfgOrig = getenv('ESTUDOS_ORIGEM')) && $origem === $cfgOrig) {
  header('Access-Control-Allow-Origin: ' . $origem);
  header('Vary: Origin');
  header('Access-Control-Allow-Headers: Content-Type, X-Session, X-Base-Version, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access, x-api-key, x-stainless-arch, x-stainless-lang, x-stainless-os, x-stainless-package-version, x-stainless-retry-count, x-stainless-runtime, x-stainless-runtime-version, x-stainless-timeout');
  header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
  header('Access-Control-Expose-Headers: X-Version, request-id');
  header('Access-Control-Max-Age: 86400');
}
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function sai(int $c, array $d): void { http_response_code($c); header('Content-Type: application/json; charset=utf-8'); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function corpo(): array { $j = json_decode(file_get_contents('php://input') ?: '[]', true); return is_array($j) ? $j : []; }
function agora(): int { return time(); }

if (!is_dir(DIR)) mkdir(DIR, 0700, true);
if (!is_file(DIR . '/.htaccess')) file_put_contents(DIR . '/.htaccess', "Require all denied\nDeny from all\n");

function db(): PDO {
  static $pdo;
  if ($pdo) return $pdo;
  $pdo = new PDO('sqlite:' . DIR . '/app.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  $pdo->exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  $pdo->exec('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, admin INTEGER DEFAULT 0, created INTEGER)');
  $pdo->exec('CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT, exp INTEGER, tries INTEGER DEFAULT 0, sent INTEGER DEFAULT 0, window INTEGER DEFAULT 0)');
  $pdo->exec('CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER, created INTEGER, last INTEGER)');
  $pdo->exec('CREATE TABLE IF NOT EXISTS usage (user_id INTEGER, day TEXT, requests INTEGER DEFAULT 0, PRIMARY KEY (user_id, day))');
  $pdo->exec('CREATE TABLE IF NOT EXISTS backups (user_id INTEGER PRIMARY KEY, version TEXT, data TEXT, updated INTEGER)');
  return $pdo;
}

function config(): ?array { $f = DIR . '/config.php'; return is_file($f) ? (include $f) : null; }
function salva_config(array $c): void { file_put_contents(DIR . '/config.php', "<?php return " . var_export($c, true) . ";\n", LOCK_EX); }

function usuario(): ?array {
  $t = $_SERVER['HTTP_X_SESSION'] ?? ($_SERVER['HTTP_X_API_KEY'] ?? '');
  if (strlen($t) < 32) return null;
  $s = db()->prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?');
  $s->execute([hash('sha256', $t)]);
  $u = $s->fetch();
  if ($u) db()->prepare('UPDATE sessions SET last = ? WHERE hash = ?')->execute([agora(), hash('sha256', $t)]);
  return $u ?: null;
}
function exige_usuario(): array { $u = usuario(); if (!$u) sai(401, ['erro' => 'Entre na sua conta.']); return $u; }
function uso_hoje(int $uid): int { $s = db()->prepare('SELECT requests FROM usage WHERE user_id = ? AND day = ?'); $s->execute([$uid, date('Y-m-d')]); return (int) ($s->fetchColumn() ?: 0); }
function soma_uso(int $uid, int $n): void { db()->prepare('INSERT INTO usage (user_id, day, requests) VALUES (?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET requests = requests + ?')->execute([$uid, date('Y-m-d'), $n, $n]); }

$rota = '/' . trim($_SERVER['PATH_INFO'] ?? ($_GET['r'] ?? ''), '/');
$metodo = $_SERVER['REQUEST_METHOD'];
$cfg = config();

// ---------- Estado e configuração inicial ----------
if ($rota === '/status') sai(200, ['configurado' => (bool) $cfg, 'sqlite' => extension_loaded('pdo_sqlite'), 'curl' => extension_loaded('curl')]);

if ($rota === '/setup' && $metodo === 'POST') {
  if ($cfg) sai(409, ['erro' => 'O servidor já está configurado.']);
  $b = corpo();
  $key = trim((string) ($b['anthropicKey'] ?? ''));
  $admin = strtolower(trim((string) ($b['adminEmail'] ?? '')));
  if (!str_starts_with($key, 'sk-ant-') || !filter_var($admin, FILTER_VALIDATE_EMAIL)) sai(400, ['erro' => 'Informe a chave da Anthropic (sk-ant-…) e o e-mail do administrador.']);
  salva_config(['anthropicKey' => $key, 'adminEmail' => $admin, 'remetente' => 'no-reply@' . preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? 'localhost'), 'upstream' => getenv('ESTUDOS_UPSTREAM') ?: 'https://api.anthropic.com', 'dev' => (bool) getenv('ESTUDOS_DEV')]);
  sai(200, ['ok' => true]);
}
if (!$cfg) sai(503, ['erro' => 'Servidor ainda não configurado. Abra Ajustes → Conta no app para configurar.']);

// ---------- Contas: código de 6 dígitos por e-mail ----------
if ($rota === '/auth/code' && $metodo === 'POST') {
  $email = strtolower(trim((string) (corpo()['email'] ?? '')));
  if (!filter_var($email, FILTER_VALIDATE_EMAIL)) sai(400, ['erro' => 'E-mail inválido.']);
  $s = db()->prepare('SELECT * FROM codes WHERE email = ?'); $s->execute([$email]); $c = $s->fetch();
  $janela = ($c && agora() - (int) $c['window'] < 3600) ? (int) $c['window'] : agora();
  $enviados = ($c && $janela === (int) $c['window']) ? (int) $c['sent'] : 0;
  if ($enviados >= 5) sai(429, ['erro' => 'Muitos códigos pedidos. Tente de novo em uma hora.']);
  $codigo = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
  db()->prepare('INSERT INTO codes (email, hash, exp, tries, sent, window) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT(email) DO UPDATE SET hash = excluded.hash, exp = excluded.exp, tries = 0, sent = excluded.sent, window = excluded.window')
    ->execute([$email, password_hash($codigo, PASSWORD_DEFAULT), agora() + 600, $enviados + 1, $janela]);
  if (!empty($cfg['dev'])) sai(200, ['ok' => true, 'devCode' => $codigo]); // só em teste local
  $ok = @mail($email, "Seu código: $codigo", "Seu código para entrar no Estudos: $codigo\n\nVale por 10 minutos. Se não foi você, ignore este e-mail.", "From: Estudos <{$cfg['remetente']}>\r\nContent-Type: text/plain; charset=utf-8");
  if (!$ok) sai(500, ['erro' => 'Não consegui enviar o e-mail. Confira se o domínio tem e-mail ativo na Hostinger.']);
  sai(200, ['ok' => true]);
}

if ($rota === '/auth/verify' && $metodo === 'POST') {
  $b = corpo();
  $email = strtolower(trim((string) ($b['email'] ?? '')));
  $codigo = preg_replace('/\D/', '', (string) ($b['code'] ?? ''));
  $s = db()->prepare('SELECT * FROM codes WHERE email = ?'); $s->execute([$email]); $c = $s->fetch();
  if (!$c || agora() > (int) $c['exp'] || (int) $c['tries'] >= 5) sai(400, ['erro' => 'Código expirado. Peça outro.']);
  if (!password_verify($codigo, $c['hash'])) { db()->prepare('UPDATE codes SET tries = tries + 1 WHERE email = ?')->execute([$email]); usleep(400000); sai(400, ['erro' => 'Código errado.']); }
  db()->prepare('DELETE FROM codes WHERE email = ?')->execute([$email]);
  db()->prepare('INSERT OR IGNORE INTO users (email, admin, created) VALUES (?, ?, ?)')->execute([$email, $email === $cfg['adminEmail'] ? 1 : 0, agora()]);
  $s = db()->prepare('SELECT * FROM users WHERE email = ?'); $s->execute([$email]); $u = $s->fetch();
  $token = bin2hex(random_bytes(32));
  db()->prepare('INSERT INTO sessions (hash, user_id, created, last) VALUES (?, ?, ?, ?)')->execute([hash('sha256', $token), $u['id'], agora(), agora()]);
  sai(200, ['token' => $token, 'email' => $email, 'admin' => (bool) $u['admin']]);
}

if ($rota === '/me') { $u = exige_usuario(); sai(200, ['email' => $u['email'], 'admin' => (bool) $u['admin'], 'usoHoje' => uso_hoje((int) $u['id']), 'limite' => $u['admin'] ? null : LIMITE_DIA]); }

if ($rota === '/auth/logout' && $metodo === 'POST') {
  $t = $_SERVER['HTTP_X_SESSION'] ?? '';
  db()->prepare('DELETE FROM sessions WHERE hash = ?')->execute([hash('sha256', $t)]);
  sai(200, ['ok' => true]);
}

// ---------- Sincronização por conta ----------
if ($rota === '/sync') {
  $u = exige_usuario();
  $s = db()->prepare('SELECT version, data FROM backups WHERE user_id = ?'); $s->execute([$u['id']]); $bk = $s->fetch();
  $atual = $bk['version'] ?? '';
  if ($metodo === 'GET') {
    if (isset($_GET['meta'])) sai(200, ['version' => $atual]);
    if (!$bk) sai(404, ['erro' => 'Nada salvo ainda.', 'version' => '']);
    header('Content-Type: application/json; charset=utf-8'); header('X-Version: ' . $atual); echo $bk['data']; exit;
  }
  if ($metodo === 'PUT') {
    $raw = file_get_contents('php://input');
    if (strlen($raw) > 60 * 1048576) sai(413, ['erro' => 'Backup grande demais.']);
    $d = json_decode($raw, true);
    if (!is_array($d) || ($d['app'] ?? '') !== 'cfa-study' || empty($d['syncedAt'])) sai(400, ['erro' => 'Backup inválido.']);
    if (!isset($_GET['force']) && $atual !== '' && ($_SERVER['HTTP_X_BASE_VERSION'] ?? '') !== $atual) sai(409, ['erro' => 'A nuvem tem dados mais novos.', 'version' => $atual]);
    $v = (string) $d['syncedAt'];
    db()->prepare('INSERT INTO backups (user_id, version, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET version = excluded.version, data = excluded.data, updated = excluded.updated')->execute([$u['id'], $v, $raw, agora()]);
    sai(200, ['version' => $v]);
  }
}

// ---------- Ponte para a API da Anthropic (a chave fica aqui) ----------
if (str_starts_with($rota, '/anthropic/v1/')) {
  $u = exige_usuario();
  $caminho = substr($rota, strlen('/anthropic'));
  if (!preg_match('#^/v1/messages(/batches(/[A-Za-z0-9_]+(/results|/cancel)?)?)?$#', $caminho)) sai(404, ['erro' => 'Rota não permitida.']);
  $raw = file_get_contents('php://input') ?: '';
  $custo = 0;
  if ($metodo === 'POST' && $caminho === '/v1/messages') $pedidos = [json_decode($raw, true) ?: []];
  elseif ($metodo === 'POST' && $caminho === '/v1/messages/batches') $pedidos = array_map(fn ($r) => $r['params'] ?? [], (json_decode($raw, true)['requests'] ?? []));
  else $pedidos = [];
  foreach ($pedidos as $p) {
    if (!in_array($p['model'] ?? '', MODELOS, true)) sai(400, ['type' => 'error', 'error' => ['type' => 'invalid_request_error', 'message' => 'Modelo não permitido neste servidor.']]);
    if ((int) ($p['max_tokens'] ?? 0) > MAX_TOKENS) sai(400, ['type' => 'error', 'error' => ['type' => 'invalid_request_error', 'message' => 'max_tokens acima do limite.']]);
    $custo++;
  }
  if ($custo && !$u['admin'] && uso_hoje((int) $u['id']) + $custo > LIMITE_DIA) sai(429, ['type' => 'error', 'error' => ['type' => 'rate_limit_error', 'message' => 'Limite diário de uso da IA atingido. Volta amanhã.']]);
  if ($custo) soma_uso((int) $u['id'], $custo);

  $url = rtrim($cfg['upstream'], '/') . $caminho . (empty($_SERVER['QUERY_STRING']) ? '' : '?' . preg_replace('/(^|&)r=[^&]*/', '', $_SERVER['QUERY_STRING']));
  $hdr = ['x-api-key: ' . $cfg['anthropicKey'], 'content-type: application/json', 'anthropic-version: ' . ($_SERVER['HTTP_ANTHROPIC_VERSION'] ?? '2023-06-01')];
  if (!empty($_SERVER['HTTP_ANTHROPIC_BETA'])) $hdr[] = 'anthropic-beta: ' . $_SERVER['HTTP_ANTHROPIC_BETA'];
  @set_time_limit(0);
  @ini_set('zlib.output_compression', '0');
  while (ob_get_level()) ob_end_flush();
  header('X-Accel-Buffering: no');
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_HTTPHEADER => $hdr, CURLOPT_CONNECTTIMEOUT => 20, CURLOPT_TIMEOUT => 900,
    CURLOPT_HEADERFUNCTION => function ($c, $h) {
      if (preg_match('#^HTTP/\S+\s+(\d+)#', $h, $m)) http_response_code((int) $m[1]);
      elseif (preg_match('/^(content-type|request-id):/i', $h)) header(trim($h));
      return strlen($h);
    },
    CURLOPT_WRITEFUNCTION => function ($c, $d) { echo $d; flush(); return strlen($d); },
  ]);
  if (in_array($metodo, ['POST', 'PUT'], true)) curl_setopt($ch, CURLOPT_POSTFIELDS, $raw);
  if (!curl_exec($ch)) { if (!headers_sent()) sai(502, ['type' => 'error', 'error' => ['type' => 'api_error', 'message' => 'Falha ao falar com a Anthropic: ' . curl_error($ch)]]); }
  exit;
}

sai(404, ['erro' => 'Rota não encontrada.']);
