/**
 * A long message cut into pages that Telegram takes (ADR-0054): a block is
 * never split between two pages, and each page says which findings it names —
 * only those may be marked as told. Past MAX_PAGES, the rest is counted, not
 * named: it stays to be told, and the next message says it.
 */
export const TELEGRAM_MAX = 4096;
/** Five full messages in a row are already a lot to read on a phone. */
export const MAX_PAGES = 5;

/** One finding's lines; `id` null for a block that is no finding (the trust record). */
export interface Block {
  readonly id: number | null;
  readonly text: string;
}

export interface Page {
  readonly text: string;
  /** The findings this page names, in order. */
  readonly ids: readonly number[];
}

/** " (12/12)" at most: the page number, on the title line, when there are several. */
const NUMBER_ROOM = 8;
const more = (n: number) =>
  `\n\n+ ${n} autre(s) constat(s), sans place ici : npm run securite -- constats`;

/** Cut by whole characters: half an emoji is refused by some readers. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${/[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut}…`;
}

/**
 * `head`: its first line is the title, repeated on every page; the rest on the
 * first only. `tail`: on every page (the AI notice belongs to each page with a
 * comment). Always at least one page.
 */
export function paginate(
  head: string,
  blocks: readonly Block[],
  tail: readonly string[],
): readonly Page[] {
  const [title = "", ...intro] = head.split("\n");
  const footer = tail.length > 0 ? `\n\n${tail.join("\n")}` : "";
  const room =
    TELEGRAM_MAX - footer.length - more(blocks.length).length - NUMBER_ROOM - title.length;
  const pages: { body: string; ids: number[] }[] = [
    { body: clip(intro.length > 0 ? `\n${intro.join("\n")}` : "", room), ids: [] },
  ];
  let left = 0;
  for (const [i, block] of blocks.entries()) {
    const text = `\n\n${clip(block.text, room - 2)}`;
    let page = pages.at(-1) as { body: string; ids: number[] };
    if (page.body.length + text.length > room) {
      if (pages.length === MAX_PAGES) {
        left = blocks.length - i;
        break;
      }
      page = { body: "", ids: [] };
      pages.push(page);
    }
    page.body += text;
    if (block.id !== null) page.ids.push(block.id);
  }
  return pages.map((page, i) => {
    const number = pages.length > 1 ? ` (${i + 1}/${pages.length})` : "";
    const rest = left > 0 && i === pages.length - 1 ? more(left) : "";
    return { text: `${title}${number}${page.body}${rest}${footer}`, ids: page.ids };
  });
}
