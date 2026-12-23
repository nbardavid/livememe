import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { Client, escapeMarkdown, Events, GatewayIntentBits, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction, type Guild } from 'discord.js';
import { WebSocketServer, type WebSocket } from 'ws';

const PORT = Number(process.env.PORT || 3210);
const HOST = process.env.HOST; // 127.0.0.1 in production, behind the tunnel
const DATA_DIR = process.env.DATA_DIR || import.meta.dirname; // links.json + downloaded videos
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`; // how clients reach /media
const SEND_KEY = process.env.SEND_KEY; // protects POST /send (tests, future web UI)
const KLIPY_KEY = process.env.KLIPY_KEY; // klipy.com links, see klipyFile()
const PYTHON = process.env.YTDLP_PYTHON || 'python3'; // must be able to import yt_dlp, see ytdl.py
const DELAY_MS = 2000; // every client preloads during this delay, then all play together
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const LINKS_FILE = path.join(DATA_DIR, 'links.json');

type Kind = 'image' | 'video';
interface Author {
  name?: string;
  avatar?: string;
}
interface MemeInput {
  url: string;
  kind: Kind;
  caption?: string;
  author?: Author;
}
interface Peer extends WebSocket {
  userId?: string;
  code?: string;
  pest?: boolean; // app recent enough for /nuisible
}

fs.rmSync(MEDIA_DIR, { recursive: true, force: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

// --- HTTP: /media for downloaded videos, POST /send for tests ----------------------

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://x');
  if (req.method === 'GET' && pathname.startsWith('/media/')) return serveMedia(path.basename(pathname), req, res);
  if (req.method === 'GET' && bundle && pathname === `/bundle/${bundle.version}`) return res.end(bundle.raw);
  if (req.method !== 'POST' || (pathname !== '/send' && pathname !== '/bundle')) return res.end('livememe\n');
  if (!SEND_KEY || req.headers.authorization !== SEND_KEY) return res.writeHead(401).end('unauthorized\n');
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', async () => {
    try {
      if (pathname === '/bundle') return res.end(`told ${publishBundle(body)} app(s)\n`);
      const meme = JSON.parse(body);
      if (meme.pest) return res.end(`${JSON.stringify(await releasePest(String(meme.pest), meme.kind ?? 'pigeon', meme.author))}\n`); // test /nuisible without Discord
      res.end(`sent to ${broadcast({ ...meme, ...(await resolveMedia(meme.url, meme.kind)) })}\n`);
    } catch (e) {
      res.writeHead(400).end(`${(e as Error).message}\n`);
    }
  });
});

// --- App updates: the latest signed copy of the app's code (app/ship.mjs) ------------

const BUNDLE_FILE = path.join(DATA_DIR, 'bundle.json');
const readBundle = (raw: string) => ({ raw, version: String((JSON.parse(raw) as { version: unknown }).version) });
let bundle = fs.existsSync(BUNDLE_FILE) ? readBundle(fs.readFileSync(BUNDLE_FILE, 'utf8')) : null;

function publishBundle(raw: string) {
  const next = readBundle(raw);
  if (!/^\d+\.\d+\.\d+$/.test(next.version)) throw new Error('bad version');
  fs.writeFileSync(BUNDLE_FILE, raw);
  bundle = next;
  console.log(`app ${bundle.version} published`);
  return deliver(JSON.stringify({ type: 'version', version: bundle.version }));
}

// Range support: Chromium needs it to start videos whose index sits at the end of the file.
function serveMedia(name: string, req: http.IncomingMessage, res: http.ServerResponse) {
  const file = path.join(MEDIA_DIR, name);
  let size: number;
  try {
    size = fs.statSync(file).size;
  } catch {
    return res.writeHead(404).end();
  }
  const headers = { 'content-type': name.endsWith('.webm') ? 'video/webm' : 'video/mp4', 'accept-ranges': 'bytes' };
  const [, s, e] = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [];
  if (s === undefined) {
    res.writeHead(200, { ...headers, 'content-length': size });
    return fs.createReadStream(file).pipe(res);
  }
  const start = +s;
  const end = e ? Math.min(+e, size - 1) : size - 1;
  if (start >= size) return res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
  res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
  fs.createReadStream(file, { start, end }).pipe(res);
}

// --- Media: direct links as-is, video sites through yt-dlp ---------------------------

// Pages, not files: skip the HEAD probe and go straight to yt-dlp.
const VIDEO_SITES = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|x\.com|twitter\.com|twitch\.tv|reddit\.com|streamable\.com)$/;

async function resolveMedia(url: string, kind?: Kind): Promise<{ url: string; kind: Kind }> {
  if (!/^https?:\/\//.test(url ?? '')) throw new Error('lien invalide');
  if (kind) return { url, kind }; // Discord attachments already say what they are
  const klipy = /^https:\/\/(?:www\.)?klipy\.com\/(gifs|stickers)\/([\w-]+)/.exec(url);
  if (klipy) return { url: await klipyFile(klipy[1], klipy[2]), kind: 'image' };
  const tweet = /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/\w+\/status\/(\d+)/.exec(url);
  if (tweet) return tweetMedia(tweet[1]);
  const insta = /^https:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/.exec(url);
  const photo = insta && (await instaPhoto(insta[1]));
  if (photo) return { url: photo, kind: 'image' };
  if (!VIDEO_SITES.test(new URL(url).hostname)) {
    const head = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) }).catch(() => null);
    const type = head?.ok ? (head.headers.get('content-type') ?? '') : '';
    if (type.startsWith('image/')) return { url, kind: 'image' };
    if (type.startsWith('video/')) return { url, kind: 'video' };
  }
  const id = crypto.randomUUID();
  try {
    await ytdl(url, path.join(MEDIA_DIR, `${id}.%(ext)s`));
  } catch (e) {
    console.error(`yt-dlp failed for ${url}: ${(e as Error).message}`);
    throw new Error('impossible de récupérer cette vidéo');
  }
  const file = fs.readdirSync(MEDIA_DIR).find((f) => f.startsWith(id) && !f.endsWith('.part'));
  if (!file) throw new Error('vidéo trop longue (5 min max) ou trop lourde');
  setTimeout(() => fs.rmSync(path.join(MEDIA_DIR, file), { force: true }), 3600_000);
  return { url: `${PUBLIC_URL}/media/${file}`, kind: 'video' };
}

// klipy.com pages sit behind a bot check; their API gives the file from the page's slug.
async function klipyFile(type: string, slug: string): Promise<string> {
  if (!KLIPY_KEY) throw new Error('liens KLIPY pas encore activés');
  const res = await fetch(`https://api.klipy.com/api/v1/${KLIPY_KEY}/${type}/items?slugs=${encodeURIComponent(slug)}`, {
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  type File = Record<string, { url: string } | undefined>;
  const body = res?.ok ? ((await res.json()) as { data?: { data?: { file?: Record<string, File | undefined> }[] } }) : null;
  const file = body?.data?.data?.[0]?.file;
  const gif = file?.hd?.gif?.url ?? file?.md?.gif?.url;
  if (!gif) {
    console.error(`klipy failed for ${type}/${slug}: HTTP ${res?.status}`);
    throw new Error('GIF KLIPY introuvable');
  }
  return gif;
}

// Tweets: yt-dlp misses photos and some videos; fxtwitter (FixTweet's public API) gives the
// first photo, video or gif as a direct file on Twitter's own CDN.
async function tweetMedia(id: string): Promise<{ url: string; kind: Kind }> {
  type Media = { type: 'photo' | 'video' | 'gif'; url: string; duration?: number };
  const res = await fetch(`https://api.fxtwitter.com/status/${id}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { tweet?: { media?: { all?: Media[] } } } | null) : null;
  if (!body) {
    console.error(`fxtwitter failed for ${id}: HTTP ${res?.status}`);
    throw new Error('impossible de lire ce tweet');
  }
  const media = body.tweet?.media?.all?.[0];
  if (!media) throw new Error('pas de photo ni de vidéo dans ce tweet');
  if (media.type === 'photo') return { url: media.url, kind: 'image' };
  if ((media.duration ?? 0) > 300) throw new Error('vidéo trop longue (5 min max)');
  return { url: media.url, kind: 'video' };
}

// Instagram: yt-dlp handles reels and videos, but not photo posts. The public embed page
// carries the post's JSON; for a photo (or a carousel, first item) return its image.
async function instaPhoto(code: string): Promise<string | undefined> {
  const res = await fetch(`https://www.instagram.com/p/${code}/embed/captioned/`, {
    headers: { 'user-agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const html = (await res?.text()) ?? '';
  const ctx = /"contextJSON":("(?:[^"\\]|\\.)*")/.exec(html)?.[1];
  // ponytail: some posts ship no JSON, only the rendered image; a video without JSON would show its poster.
  if (!ctx) return /class="EmbeddedMediaImage"[^>]*?src="([^"]+)"/.exec(html)?.[1].replaceAll('&amp;', '&');
  try {
    type Node = { is_video?: boolean; display_url?: string };
    const media: (Node & { edge_sidecar_to_children?: { edges: { node: Node }[] } }) | undefined = JSON.parse(JSON.parse(ctx!))
      .gql_data?.shortcode_media;
    const first = media?.edge_sidecar_to_children?.edges[0]?.node ?? media;
    return first && !first.is_video ? first.display_url : undefined; // videos go to yt-dlp
  } catch {
    return undefined;
  }
}

// One long-lived Python process with yt-dlp already imported (ytdl.py), restarted if it dies.
let helper: ChildProcessWithoutNullStreams;
const waiting = new Map<string, (error?: string) => void>();

function startHelper() {
  helper = spawn(PYTHON, [path.join(import.meta.dirname, 'ytdl.py')]);
  helper.stderr.pipe(process.stderr);
  readline.createInterface({ input: helper.stdout }).on('line', (line) => {
    const { id, error } = JSON.parse(line) as { id: string; error?: string };
    waiting.get(id)?.(error);
  });
  helper.on('exit', (code) => {
    console.error(`ytdl helper exited (${code}), restarting`);
    for (const done of waiting.values()) done('helper exited');
    setTimeout(startHelper, 1000);
  });
}
startHelper();

function ytdl(url: string, out: string): Promise<void> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done('timeout'), 90_000);
    function done(error?: string) {
      clearTimeout(timer);
      waiting.delete(id);
      if (error) reject(new Error(error));
      else resolve();
    }
    waiting.set(id, done);
    helper.stdin.write(`${JSON.stringify({ id, url, out })}\n`);
  });
}

// --- App connections -----------------------------------------------------------

// Each app is linked once to a Discord account: it shows a code, the person
// types /lier <code>, the app gets a token it sends back on every connection.
const links: Record<string, string> = (() => {
  try {
    return JSON.parse(fs.readFileSync(LINKS_FILE, 'utf8')); // token -> Discord user id
  } catch {
    return {};
  }
})();
const pending = new Map<string, Peer>(); // code -> app waiting for /lier
const send = (ws: Peer, msg: object) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));

const wss = new WebSocketServer({ server });
wss.on('connection', (ws: Peer) => {
  ws.on('message', (raw) => {
    let msg: { type?: string; token?: string; pest?: boolean; version?: string; id?: string; how?: string };
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (msg.type === 'pest-done') {
      const pest = msg.id ? pests.get(msg.id) : undefined;
      if (pest && pest.userId === ws.userId) pest.end(msg.how === 'killed' ? 'killed' : 'skipped', ws);
      return;
    }
    if (msg.type !== 'hello') return;
    ws.pest = msg.pest === true;
    ws.userId = msg.token ? links[msg.token] : undefined;
    console.log(`client connected (${ws.userId ? `user ${ws.userId}` : 'not linked'}, ${wss.clients.size} total, app ${String(msg.version ?? '< 0.4').slice(0, 12)})`);
    if (bundle) send(ws, { type: 'version', version: bundle.version });
    if (ws.userId) return send(ws, { type: 'linked' });
    askForCode(ws);
  });
  ws.on('close', () => ws.code && pending.delete(ws.code));
});
setInterval(() => wss.clients.forEach((ws) => ws.ping()), 30_000); // keeps proxies from closing idle sockets

function askForCode(ws: Peer) {
  do ws.code = String(crypto.randomInt(100000, 1000000));
  while (pending.has(ws.code));
  pending.set(ws.code, ws);
  send(ws, { type: 'code', code: ws.code });
}

const saveLinks = () => fs.writeFileSync(LINKS_FILE, JSON.stringify(links, null, 2));

function link(code: string, userId: string) {
  const ws = pending.get(code);
  if (!ws) return false;
  const token = crypto.randomUUID();
  links[token] = userId;
  saveLinks();
  pending.delete(code);
  ws.userId = userId;
  send(ws, { type: 'linked', token });
  return true;
}

// Forgets every app linked to this account; the open ones show a new code right away.
function unlinkAll(userId: string) {
  let n = 0;
  for (const token in links) if (links[token] === userId) (delete links[token], n++);
  saveLinks();
  for (const ws of wss.clients as Set<Peer>) {
    if (ws.userId !== userId) continue;
    ws.userId = undefined;
    askForCode(ws);
  }
  return n;
}

// With a guild: only apps whose owner sits in one of its voice channels.
// Without (POST /send tests): every connected app.
function broadcast({ url, kind, caption = '', author = {} }: MemeInput, guild?: Guild | null) {
  if (!/^https?:\/\//.test(url ?? '')) throw new Error('url must be http(s)');
  if (kind !== 'image' && kind !== 'video') throw new Error('kind must be image or video');
  if (author.avatar && !/^https?:\/\//.test(author.avatar)) throw new Error('avatar must be http(s)');
  const msg = JSON.stringify({
    type: 'meme',
    url,
    kind,
    caption: String(caption).slice(0, 200),
    author: { name: String(author.name ?? '?').slice(0, 40), avatar: author.avatar ?? '' },
    delay: DELAY_MS,
  });
  const n = deliver(msg, guild);
  console.log(`meme from ${author.name} -> ${n} client(s)`);
  return n;
}

function deliver(msg: string, guild?: Guild | null) {
  let n = 0;
  for (const ws of wss.clients as Set<Peer>) {
    if (ws.readyState !== ws.OPEN) continue;
    if (guild && !(ws.userId && guild.voiceStates.cache.get(ws.userId)?.channelId)) continue;
    ws.send(msg);
    n++;
  }
  return n;
}

// --- /nuisible: a pest on one person's screen until they kill it --------------------

const PEST_MS = 60_000; // then it leaves by itself, e.g. when a game holds the mouse
const PESTS = {
  pigeon: { name: 'Pigeon', icon: '🐦', released: 'Pigeon lâché', yours: 'ton pigeon', left: 'Il est reparti tout seul' },
  brigitte: { name: 'Brigitte', icon: '🚬', released: 'Brigitte lâchée', yours: 'Brigitte', left: 'Elle est repartie toute seule' },
  warrox: { name: 'Warrox', icon: '🍫', released: 'Warrox lâché', yours: 'Warrox', left: 'Il est reparti tout seul' },
  gadget: { name: 'inspecteur', icon: '🕵️', released: 'Inspecteur lâché', yours: 'Inspecteur', left: 'Il est reparti tout seul' },
  bigo: { name: 'Bigo', icon: '🌿', released: 'Bigo lâché', yours: 'Bigo', left: 'Sa meuf est venue le chercher' },
  crotte: { name: 'Petite crotte', icon: '💩', released: 'Petite crotte lâchée', yours: 'Petite crotte', left: 'Il est parti digérer ses trois bagels' },
};
type PestKind = keyof typeof PESTS;
const PEST_KINDS = Object.keys(PESTS) as PestKind[];
const GANG = [
  { kind: 'brigitte', name: 'Brigitte', entry: 'left' },
  { kind: 'warrox', name: 'Warrox', entry: 'right' },
  { kind: 'gadget', name: 'inspecteur', entry: 'bottom' },
  { kind: 'bigo', name: 'Bigo', entry: 'left-low' },
  { kind: 'crotte', name: 'Petite crotte', entry: 'right-high' },
] as const;
type PestResult = { how: 'killed' | 'skipped' | 'timeout'; seconds: number };
const pests = new Map<string, { userId: string; end: (how: PestResult['how'], source?: Peer) => void }>(); // by release ID

const pestPeers = (userId: string) =>
  [...(wss.clients as Set<Peer>)].filter((ws) => ws.readyState === ws.OPEN && ws.userId === userId && ws.pest);

// Shows on all their devices; the first one to kill it ends it everywhere.
function releasePest(userId: string, kind: PestKind, author?: Author, entry?: (typeof GANG)[number]['entry']): Promise<PestResult> {
  const id = crypto.randomUUID();
  const start = Date.now();
  return new Promise((resolve) => {
    const timer = setTimeout(() => end('timeout'), PEST_MS);
    function end(how: PestResult['how'], source?: Peer) {
      clearTimeout(timer);
      pests.delete(id);
      // The reporting client plays its own fall. Only dismiss this release on the others.
      for (const ws of pestPeers(userId)) {
        if (ws !== source) send(ws, { type: 'pest-end', id });
      }
      resolve({ how, seconds: (Date.now() - start) / 1000 });
    }
    pests.set(id, { userId, end });
    pestPeers(userId).forEach((ws) => send(ws, { type: 'pest', id, kind, author, entry }));
  });
}

server.listen(PORT, HOST, () => console.log(`listening on ${HOST ?? '*'}:${PORT}`));

// --- Discord ---------------------------------------------------------------------

if (process.env.DISCORD_TOKEN) {
  const memeCommand = new SlashCommandBuilder()
    .setName('meme')
    .setDescription("Affiche un mème sur l'écran des gens en vocal")
    .addAttachmentOption((o) => o.setName('fichier').setDescription('Image, gif ou vidéo'))
    .addStringOption((o) => o.setName('lien').setDescription('Lien TikTok, YouTube, image ou vidéo'))
    .addStringOption((o) => o.setName('legende').setDescription('Texte sous le mème').setMaxLength(200));
  const stopCommand = new SlashCommandBuilder().setName('stop').setDescription('Coupe le mème en cours chez tout le monde');
  const clearCommand = new SlashCommandBuilder()
    .setName('clearqueue')
    .setDescription("Coupe le mème en cours et vide la file d'attente chez tout le monde");
  const linkCommand = new SlashCommandBuilder()
    .setName('lier')
    .setDescription('Relie ton app LiveMeme à ton compte Discord')
    .addStringOption((o) => o.setName('code').setDescription("Le code affiché dans le menu de l'app").setRequired(true));

  const unlinkCommand = new SlashCommandBuilder().setName('delier').setDescription('Déconnecte toutes tes apps LiveMeme (PC vendu, prêté…)');

  const gangCommand = new SlashCommandBuilder()
    .setName('gang')
    .setDescription("Envoie Brigitte, Warrox, l’inspecteur, Bigo et Petite crotte ensemble sur un écran")
    .addUserOption((o) => o.setName('personne').setDescription('La personne en vocal').setRequired(true));

  const pestCommand = new SlashCommandBuilder()
    .setName('nuisible')
    .setDescription("Lâche un nuisible sur l'écran de quelqu'un en vocal")
    .addUserOption((o) => o.setName('cible').setDescription('La victime').setRequired(true))
    .addStringOption((o) =>
      o.setName('qui').setDescription('Au hasard si tu ne choisis pas').addChoices(...PEST_KINDS.map((value) => ({ name: PESTS[value].name, value }))),
    );

  const bot = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
  // Guild commands show up instantly, global ones can lag.
  const register = (g: Guild) =>
    g.commands.set([memeCommand, stopCommand, clearCommand, linkCommand, unlinkCommand, pestCommand, gangCommand]).then(
      () => console.log(`discord: commands ready on "${g.name}"`),
      (e: Error) => console.error(`discord: commands failed on "${g.name}": ${e.message}`),
    );
  bot.once(Events.ClientReady, (c) => {
    console.log(`discord: logged in as ${c.user.tag}`);
    c.guilds.cache.forEach(register);
  });
  bot.on(Events.GuildCreate, register);

  // Rule: every reply is Ephemeral. The bot never posts anything the whole channel can see.
  const handle = async (i: ChatInputCommandInteraction) => {
    if (i.commandName === 'lier') {
      const ok = link(i.options.getString('code', true).trim(), i.user.id);
      await i.reply({
        content: ok ? 'App liée à ton compte. Tu verras les mèmes quand tu es en vocal.' : "Code inconnu : regarde celui affiché dans le menu de l'app.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (i.commandName === 'delier') {
      const n = unlinkAll(i.user.id);
      await i.reply({
        content: n ? `${n} app(s) déconnectée(s). Refais /lier avec le code de chaque appareil que tu gardes.` : "Aucune app n'était liée à ton compte.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (i.commandName === 'stop' || i.commandName === 'clearqueue') {
      const stop = i.commandName === 'stop';
      const n = deliver(JSON.stringify({ type: stop ? 'stop' : 'clear' }), i.guild);
      await i.reply({ content: `${stop ? 'Mème coupé' : 'File vidée'} pour ${n} personne(s) en vocal.`, flags: MessageFlags.Ephemeral });
      return;
    }
    if (i.commandName === 'nuisible' || i.commandName === 'gang') {
      if (!i.inCachedGuild()) return;
      const target = i.commandName === 'gang' ? 'personne' : 'cible';
      const user = i.options.getUser(target, true);
      const name = escapeMarkdown(i.options.getMember(target)?.displayName ?? user.displayName);
      const no = !i.guild.voiceStates.cache.get(user.id)?.channelId
        ? `${name} n'est pas en vocal.`
        : !pestPeers(user.id).length
          ? `${name} n'a pas l'app ouverte, ou pas encore la dernière version.`
          : '';
      if (no) {
        await i.reply({ content: no, flags: MessageFlags.Ephemeral });
        return;
      }
      const author = { name: i.member.displayName, avatar: i.member.displayAvatarURL({ size: 128 }) };
      if (i.commandName === 'gang') {
        const results = Promise.all(GANG.map(({ kind, entry }) => releasePest(user.id, kind, author, entry)));
        await i.reply({
          content: `Brigitte, Warrox, l’inspecteur, Bigo et Petite crotte arrivent chez **${name}** !`,
          flags: MessageFlags.Ephemeral,
        });
        const status = { killed: 'éliminé', skipped: 'raccourci utilisé', timeout: 'temps écoulé' };
        const lines = (await results).map(({ how, seconds }, index) => {
          const label = how === 'killed' && ['brigitte', 'crotte'].includes(GANG[index].kind) ? 'éliminée' : status[how];
          return `${GANG[index].name} · ${label} en ${seconds.toFixed(1).replace('.', ',')} s`;
        });
        await i.editReply([`Résultats chez **${name}**`, ...lines].join('\n'));
        return;
      }
      const kind = (i.options.getString('qui') ?? PEST_KINDS[Math.floor(Math.random() * PEST_KINDS.length)]) as PestKind;
      const { icon, released, yours, left } = PESTS[kind];
      const stats = kind === 'crotte' ? '\n🏋️ Sport 0/10 · Œstrogènes 999/10 · Gougouttes en roue libre · 🥯 3 bagels deux fois par semaine' : '';
      const result = releasePest(user.id, kind, author);
      // Only the sender sees this, nothing shows in the channel. <t:…:R> is a live counter.
      await i.reply({ content: `${icon} ${released} chez **${name}**, <t:${Math.floor(Date.now() / 1000)}:R>…${stats}`, flags: MessageFlags.Ephemeral });
      const { how, seconds } = await result;
      const time = `${seconds.toFixed(1).replace('.', ',')} s`;
      await i.editReply(
        how === 'killed'
          ? `${icon} **${name}** a mis **${time}** à se débarrasser de ${yours}.`
          : how === 'skipped'
            ? `${icon} **${name}** a triché avec le raccourci clavier après ${time}.`
            : `${icon} **${name}** n'a pas réussi en ${PEST_MS / 1000} s. ${left}.`,
      );
      return;
    }
    if (i.commandName !== 'meme') return;
    const file = i.options.getAttachment('fichier');
    const url = file?.url ?? i.options.getString('lien');
    if (!url) {
      await i.reply({ content: 'Il faut un fichier ou un lien.', flags: MessageFlags.Ephemeral });
      return;
    }
    await i.deferReply({ flags: MessageFlags.Ephemeral }); // yt-dlp can take longer than Discord's 3s
    const fileKind: Kind | undefined = file?.contentType?.startsWith('video/') ? 'video' : file?.contentType?.startsWith('image/') ? 'image' : undefined;
    const member = i.inCachedGuild() ? i.member : null;
    try {
      const n = broadcast(
        {
          ...(await resolveMedia(url, fileKind)),
          caption: i.options.getString('legende') ?? '',
          author: { name: member?.displayName ?? i.user.displayName, avatar: (member ?? i.user).displayAvatarURL({ size: 128 }) },
        },
        i.guild,
      );
      await i.editReply(n ? `Affiché pour ${n} personne(s) en vocal.` : "Personne en vocal n'a l'app ouverte, rien d'affiché.");
    } catch (e) {
      await i.editReply(`Pas envoyé : ${(e as Error).message}`);
    }
  };
  bot.on(Events.InteractionCreate, async (i) => {
    if (!i.isChatInputCommand()) return;
    await handle(i);
    // Replies clean up after themselves, 60 s after their final text. Already dismissed by hand: nothing to do.
    if (i.replied || i.deferred) setTimeout(() => i.deleteReply().catch(() => {}), 60_000);
  });

  bot.login(process.env.DISCORD_TOKEN);
} else {
  console.log('DISCORD_TOKEN missing: bot disabled, POST /send only');
}
