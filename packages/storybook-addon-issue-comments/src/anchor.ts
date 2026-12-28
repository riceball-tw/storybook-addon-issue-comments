/** Where a comment sits, relative to an element so that it survives resizing. */
interface Position {
  selector: string;
  /** Offset from the element's top left corner, as a fraction of its size. */
  x: number;
  y: number;
  /** Canvas size when the comment was placed. */
  viewport: [width: number, height: number];
}

export type Placement =
  | (Position & { type: 'pin' })
  | (Position & { type: 'section'; w: number; h: number });

export type Anchor = Placement & {
  storyId: string;
  /** Tells Storybooks apart that share a repository, see `StorybookIdentity`. */
  storybookId?: string;
};

/** Which Storybook this is, if several of them keep their comments in one repository. */
export interface StorybookIdentity {
  /** In a composition, also the key of the ref. */
  storybookId?: string;
  /** The Storybook of comments that do not tell theirs. */
  defaultStorybookId?: string;
}

/** Story ids are only unique within a Storybook. Without anything to compare, the pin may belong. */
export function isFromStorybook(anchor: Anchor, { storybookId, defaultStorybookId }: StorybookIdentity) {
  const origin = anchor.storybookId ?? defaultStorybookId;
  return !origin || !storybookId || origin === storybookId;
}

const MAX_TOKEN_LENGTH = 4000;

/** Base64url, because Storybook does not escape custom query params when it navigates. */
export function encodeAnchor(anchor: Anchor): string {
  const bytes = new TextEncoder().encode(JSON.stringify(anchor));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Tokens come from shared links, so anything malformed is rejected. */
export function decodeAnchor(token: unknown): Anchor | null {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null;
  try {
    const binary = atob(token.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return parseAnchor(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

export function parseAnchor(value: unknown): Anchor | null {
  if (typeof value !== 'object' || value === null) return null;
  const { type, storyId, storybookId, selector, x, y, w, h, viewport } = value as Record<string, unknown>;

  if (typeof storyId !== 'string' || typeof selector !== 'string') return null;
  if (storybookId !== undefined && typeof storybookId !== 'string') return null;
  if (!isNumber(x) || !isNumber(y)) return null;
  if (!Array.isArray(viewport) || viewport.length !== 2 || !viewport.every(isNumber)) return null;

  const position = {
    storyId,
    ...(storybookId && { storybookId }),
    selector,
    x,
    y,
    viewport: [viewport[0], viewport[1]] as [number, number],
  };
  if (type === 'pin') return { type, ...position };
  if (type === 'section' && isNumber(w) && isNumber(h) && w > 0 && h > 0) {
    return { type, ...position, w, h };
  }
  return null;
}

const isNumber = (value: unknown): value is number => Number.isFinite(value);
