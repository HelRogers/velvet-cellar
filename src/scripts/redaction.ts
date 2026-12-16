// The redacted private file inside each dossier.
//
// The page holds none of a guest's private file: not as text, not obscured, not
// in a script. Until the guest confirms the file is theirs, the section shows
// only blank bars, which are a drawing and stand for nothing. On confirmation
// the page asks for that one guest's file, puts the words in place under bars
// and draws the bars back in reading order. Resealing, leaving the dossier or
// refreshing the page throws the file away again.
//
// This is a courtesy barrier agreed with the hosts, not security.

type PrivateFile = {
  role: string;
  backstory: string[];
  wants: string[];
  knows: { character: string; guest: string; text: string }[];
  rounds: { round: number; title: string; text: string }[];
};
type Item = { lead?: string; words: string[]; tag: 'p' | 'li'; className?: string };
type Group = { heading?: string; list?: 'ul' | 'ol'; className?: string; items: Item[] };
type State = 'redacted' | 'opening' | 'revealing' | 'revealed' | 'resealing';
type Mode = 'bars' | 'words' | 'plain';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const SENTENCE_END = /[.!?…]["”’)\]]*$/;
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

const MESSAGES = {
  unticked: 'Tick the box to confirm this file is yours before unredacting it.',
  missing: 'This file has not reached the archive yet. Please ask Carys or Tom.',
  failed: 'This file could not be opened just now. Check your connection and try again.',
};

/** Ask for one guest's private file. The answer is never cached, and never kept once the file is resealed. */
async function fetchFile(slug: string): Promise<PrivateFile | 'missing' | 'failed'> {
  // The private review copy has no server behind it: it carries one made-up file, clearly marked as a sample.
  const sample = document.getElementById('dossier-sample');
  if (sample) return JSON.parse(sample.textContent ?? 'null') as PrivateFile;
  try {
    const response = await fetch(`/confidential/${encodeURIComponent(slug)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ confirmed: true }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (response.status === 404) return 'missing';
    if (!response.ok) return 'failed';
    const data = (await response.json()) as { slug?: string; file?: PrivateFile };
    const file = data.file;
    if (data.slug !== slug || !file || !Array.isArray(file.backstory) || !Array.isArray(file.wants) || !Array.isArray(file.knows) || !Array.isArray(file.rounds)) return 'failed';
    return file;
  } catch {
    return 'failed';
  }
}

/** A small repeatable generator, so each dossier's blank bars look hand-drawn but never change between visits. */
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function createController(section: HTMLElement) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => section.querySelector<T>(selector)!;
  const body = find('[data-private-body]');
  const gate = find<HTMLFormElement>('[data-private-gate]');
  const confirm = find<HTMLInputElement>('[data-private-confirm]');
  const submit = find<HTMLButtonElement>('[data-private-submit]');
  const error = find('[data-private-error]');
  const after = find('[data-private-after]');
  const note = find('[data-private-note]');
  const status = find('[data-private-status]');
  const head = find('[data-private-focus]');
  const resealButton = find<HTMLButtonElement>('[data-private-reseal]');
  const slug = section.dataset.key ?? '';
  const labels = JSON.parse(section.dataset.labels ?? '[]') as string[];
  const submitLabel = submit.textContent ?? '';

  let groups: Group[] | null = null; // the open file; null whenever the dossier is sealed
  let state: State = 'redacted';
  let timers: number[] = [];
  let run = 0; // bumps whenever the file is reset, so stale callbacks and late answers do nothing

  const setState = (next: State) => {
    state = next;
    section.dataset.state = next;
  };
  const later = (fn: () => void, ms: number) => {
    const mine = run;
    timers.push(window.setTimeout(() => mine === run && fn(), ms));
  };
  const cancel = () => {
    timers.forEach((timer) => window.clearTimeout(timer));
    timers = [];
    run++;
  };

  /** Arrange a fetched file under the hosts' four headings. */
  const arrange = (file: PrivateFile): Group[] => {
    const [backstory = 'Private backstory', wants = 'What you want', knows = 'Who you know', rounds = 'What to expect'] = labels;
    const out: Group[] = [];
    if (file.role) out.push({ className: 'private-role', items: [{ tag: 'p', lead: 'Role on file', words: words(file.role), className: 'private-role-line' }] });
    out.push({ heading: backstory, items: file.backstory.map((text) => ({ tag: 'p' as const, words: words(text) })) });
    out.push({ heading: wants, list: 'ul', className: 'private-list', items: file.wants.map((text) => ({ tag: 'li' as const, words: words(text) })) });
    out.push({
      heading: knows,
      list: 'ul',
      className: 'private-list private-list--who',
      // The character, with the guest's real name in brackets, then what links them.
      items: file.knows.map((entry) => ({ tag: 'li' as const, lead: `${entry.character} (${entry.guest})`, words: words(entry.text) })),
    });
    out.push({
      heading: rounds,
      list: 'ol',
      className: 'private-list private-list--rounds',
      items: [...file.rounds].sort((a, b) => a.round - b.round).map((entry) => ({ tag: 'li' as const, lead: `Round ${entry.round}. ${entry.title}`, words: words(entry.text) })),
    });
    return out;
  };

  /** Blank bars under the four headings: a drawing of a redacted file, made from nothing but the guest's address. */
  const blank = (): Group[] => {
    const random = seeded(slug);
    const bars = (count: number) => Array.from({ length: count }, () => 'x'.repeat(2 + Math.floor(random() * 9)));
    const count = (min: number, spread: number) => min + Math.floor(random() * spread);
    const [backstory = '', wants = '', knows = '', rounds = ''] = labels;
    return [
      { heading: backstory, items: [{ tag: 'p', words: bars(count(52, 16)) }, { tag: 'p', words: bars(count(40, 16)) }] },
      { heading: wants, list: 'ul', className: 'private-list', items: Array.from({ length: 3 }, () => ({ tag: 'li' as const, words: bars(count(12, 6)) })) },
      { heading: knows, list: 'ul', className: 'private-list private-list--who', items: Array.from({ length: 3 }, () => ({ tag: 'li' as const, lead: 'xxxxxx xxxxxxx xxxxx', words: bars(count(12, 6)) })) },
      { heading: rounds, list: 'ol', className: 'private-list private-list--rounds', items: Array.from({ length: 6 }, () => ({ tag: 'li' as const, lead: 'xxxxx x xxxx xxx', words: bars(count(9, 6)) })) },
    ];
  };

  /** Width of a word in ems, in the element's own lettering. */
  const ruler = (el: HTMLElement) => {
    const style = getComputedStyle(el);
    const context = document.createElement('canvas').getContext('2d');
    const size = parseFloat(style.fontSize) || 16;
    if (context) context.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    return (word: string) => (context ? context.measureText(word).width / size : word.length * 0.45);
  };

  /** Fill one line: as empty bars, as words waiting under their bars, or as ordinary text. */
  const fill = (el: HTMLElement, list: string[], mode: Mode) => {
    if (mode === 'plain') {
      el.append(list.join(' '));
      return;
    }
    const measure = mode === 'bars' ? ruler(el) : null;
    list.forEach((word, i) => {
      const bar = document.createElement('span');
      bar.className = 'rw';
      if (SENTENCE_END.test(word) && i < list.length - 1) bar.classList.add('rw--end');
      if (i > 0 && SENTENCE_END.test(list[i - 1])) bar.classList.add('rw--start');
      if (measure) bar.style.width = `${measure(word).toFixed(3)}em`;
      else bar.textContent = word;
      el.append(bar);
      if (i < list.length - 1) el.append(' ');
    });
  };

  /** Lay the whole section out. Headings are the hosts' public labels, so they are always readable. */
  const draw = (content: Group[], mode: Mode) => {
    body.replaceChildren();
    for (const group of content) {
      const block = document.createElement('div');
      block.className = group.list ? 'private-group' : `private-group ${group.className ?? ''}`.trim();
      if (group.heading) {
        const heading = document.createElement('h4');
        heading.className = 'typed private-heading';
        heading.textContent = group.heading;
        block.append(heading);
      }
      const holder = group.list ? document.createElement(group.list) : block;
      if (group.list) {
        holder.className = group.className ?? '';
        holder.setAttribute('role', 'list');
        block.append(holder);
      }
      for (const item of group.items) {
        const line = document.createElement(item.tag);
        if (item.className) line.className = item.className;
        if (item.tag === 'li') line.setAttribute('role', 'listitem');
        holder.append(line);
        if (item.lead) {
          const lead = document.createElement('span');
          lead.className = 'private-lead';
          line.append(lead, ' ');
          fill(lead, words(item.lead), mode);
        }
        const text = document.createElement('span');
        text.className = 'private-text';
        line.append(text);
        fill(text, item.words, mode);
      }
      body.append(block);
    }
    return [...body.querySelectorAll<HTMLElement>('.rw')];
  };

  const stagger = (bars: HTMLElement[], sweep: number) =>
    bars.forEach((bar, i) => bar.style.setProperty('--d', `${Math.round((i / Math.max(1, bars.length - 1)) * sweep)}ms`));

  const resetGate = () => {
    confirm.checked = false;
    confirm.disabled = false;
    confirm.removeAttribute('aria-invalid');
    submit.disabled = false;
    submit.textContent = submitLabel;
    error.hidden = true;
    error.textContent = MESSAGES.unticked;
    gate.hidden = false;
    after.hidden = true;
  };

  const showRedacted = () => {
    groups = null; // a sealed dossier keeps nothing
    draw(blank(), 'bars');
    body.setAttribute('aria-hidden', 'true');
    note.hidden = false;
    resetGate();
    setState('redacted');
  };

  const refuse = (message: string) => {
    submit.disabled = false;
    submit.textContent = submitLabel;
    confirm.disabled = false;
    error.textContent = message;
    error.hidden = false;
    status.textContent = '';
    setState('redacted');
  };

  const reveal = async () => {
    if (state !== 'redacted') return;
    cancel();
    const mine = run;
    setState('opening');
    submit.disabled = true;
    submit.textContent = 'Opening the file…';
    confirm.disabled = true;
    error.hidden = true;
    status.textContent = 'The file is being fetched.';

    const file = await fetchFile(slug);
    if (mine !== run) return; // the guest has moved on: the answer is dropped unread
    if (file === 'missing') return refuse(MESSAGES.missing);
    if (file === 'failed') return refuse(MESSAGES.failed);
    const content = (groups = arrange(file));

    setState('revealing');
    gate.hidden = true;
    after.hidden = false;
    status.textContent = 'The private file is being unredacted.';
    head.focus({ preventScroll: true });
    head.scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'auto' : 'smooth' });

    const finish = () => {
      draw(content, 'plain');
      body.removeAttribute('aria-hidden');
      note.hidden = true;
      setState('revealed');
      status.textContent = 'The private file is now unredacted and can be read.';
    };
    section.classList.add('is-fading');
    later(() => section.classList.remove('is-fading'), 260);
    if (reduceMotion.matches) {
      finish();
      return;
    }
    // Put the words in place under the bars, then draw the bars back in reading order.
    const bars = draw(content, 'words');
    const sweep = Math.min(3200, Math.max(1100, bars.length * 9));
    stagger(bars, sweep);
    later(() => {
      void body.offsetWidth;
      bars.forEach((bar) => bar.classList.add('is-clear'));
      later(finish, sweep + 260);
    }, 380); // let the page settle at the top of the section first
  };

  const reseal = () => {
    if (state !== 'revealed' || !groups) return;
    cancel();
    const done = () => {
      section.classList.add('is-fading');
      showRedacted();
      later(() => section.classList.remove('is-fading'), 260);
      status.textContent = 'The dossier has been resealed.';
      confirm.focus({ preventScroll: true });
    };
    if (reduceMotion.matches) {
      done();
      return;
    }
    setState('resealing');
    const bars = draw(groups, 'words');
    bars.forEach((bar) => bar.classList.add('is-clear'));
    const sweep = 420;
    stagger(bars, sweep);
    void body.offsetWidth;
    bars.forEach((bar) => bar.classList.remove('is-clear'));
    later(done, sweep + 240);
  };

  gate.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state !== 'redacted') return;
    if (!confirm.checked) {
      error.textContent = MESSAGES.unticked;
      error.hidden = false;
      confirm.setAttribute('aria-invalid', 'true');
      confirm.focus();
      return;
    }
    void reveal();
  });
  confirm.addEventListener('change', () => {
    if (!confirm.checked) return;
    error.hidden = true;
    confirm.removeAttribute('aria-invalid');
  });
  resealButton.addEventListener('click', reseal);

  return {
    /** Draw the blank bars for a file that has just been opened. */
    open() {
      cancel();
      const mine = run;
      const ready = document.fonts?.ready ?? Promise.resolve();
      // Bars are measured in the page's own lettering, so wait until it has loaded.
      ready.then(() => mine === run && showRedacted());
    },
    /** A file that is closed keeps nothing readable in the page, or in memory. */
    close() {
      cancel();
      groups = null;
      body.replaceChildren();
      body.setAttribute('aria-hidden', 'true');
      note.hidden = false;
      resetGate();
      status.textContent = '';
      section.classList.remove('is-fading');
      setState('redacted');
    },
  };
}

export function initRedaction() {
  const controllers = new Map<HTMLElement, ReturnType<typeof createController>>();
  document.querySelectorAll<HTMLElement>('[data-private]').forEach((section) => controllers.set(section, createController(section)));
  let current: HTMLElement | undefined;

  // Leaving or refreshing the page seals whatever was open, so nothing is left behind in a
  // tab the browser keeps in memory. Coming back to such a tab draws the blank bars again.
  window.addEventListener('pagehide', () => controllers.forEach((controller) => controller.close()));
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    controllers.forEach((controller, section) => current?.contains(section) && controller.open());
  });

  return {
    /** Called when the open dossier changes. Every dossier starts redacted, each time it is opened. */
    show(dossier: HTMLElement | undefined) {
      if (dossier === current) return;
      current = dossier;
      controllers.forEach((controller, section) => {
        controller.close();
        if (dossier?.contains(section)) controller.open();
      });
    },
  };
}
