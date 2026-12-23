// Shapes shared by the main process, the preload and both pages.

type Position = 'center' | 'tl' | 'tr' | 'bl' | 'br';
type SettingKey = 'position' | 'displayId' | 'volume' | 'muted' | 'openAtLogin';

interface LinkState {
  state: 'connecting' | 'code' | 'linked';
  code: string;
}

interface UpdateInfo {
  version: string;
  url: string;
  dmg?: string;
  installing?: boolean;
}

interface LmState {
  link: LinkState;
  settings: { position: Position; volume: number; muted: boolean; displayId: number };
  displays: { id: number; label: string }[];
  openAtLogin: boolean;
  version: string;
  update: UpdateInfo | null;
}

interface LmApi {
  state(): Promise<LmState>;
  onState(cb: (s: LmState) => void): void;
  set(key: SettingKey, value: string | number | boolean): void;
  copy(text: string): void;
  test(): void;
  openUpdate(): void;
}

interface Meme {
  url: string;
  kind: 'image' | 'video';
  caption: string;
  author: { name: string; avatar?: string };
  delay: number;
}

interface OverlayConfig {
  position: Position;
  volume: number;
}

// How a pigeon ended: clicked to death, or chased with the skip shortcut.
type PestEnd = 'killed' | 'skipped';

// Set by boot.ts when running a downloaded bundle: tells it the start went well.
declare var bootOk: (() => void) | undefined;

type PestKind = 'pigeon' | 'brigitte' | 'warrox' | 'gadget' | 'bigo' | 'crotte';

interface Pest {
  id: string;
  kind?: PestKind;
  entry?: 'left' | 'right' | 'bottom' | 'left-low' | 'right-high';
  author?: { name: string; avatar?: string }; // who sent it
}

interface PestApi {
  hover(on: boolean): void;
  done(id: string, how: PestEnd): void;
}

declare const pestApi: PestApi; // overlay-preload.ts

// settings.html gets `lm` from the preload; overlay.html exposes these to main via executeJavaScript.
interface Window {
  lm: LmApi;
  play(m: Meme): void;
  skip(): void;
  clearAll(): void;
  configure(c: OverlayConfig): void;
  visible(what: 'meme' | 'pest', on: boolean): void;
  pest(p: Pest): void;
  pestEnd(how?: PestEnd, id?: string): void;
}
