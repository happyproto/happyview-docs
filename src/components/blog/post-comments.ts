import { onPage, whenVisible } from '../../scripts/lifecycle';
import {
  type ParentPost,
  type Platform,
  type Post,
  type Reply,
  PLATFORMS,
  platform,
  platformPostUrl,
  profileUrl,
  resolveComments,
  segments,
} from './thread';

const parts = ['error', 'header', 'parent', 'empty', 'list', 'comment', 'link'] as const;
type Part = (typeof parts)[number];
type Templates = Record<Part, HTMLTemplateElement>;

const storageKey = 'preferred-comment-platform';

const preferred = (): Platform => {
  try {
    return platform(localStorage.getItem(storageKey)) ?? PLATFORMS[0];
  } catch {
    return PLATFORMS[0];
  }
};

const take = (section: HTMLElement): Templates =>
  Object.fromEntries(
    parts.map((part) => {
      const template = section.querySelector<HTMLTemplateElement>(`template[data-template="${part}"]`)!;
      template.remove();
      return [part, template];
    }),
  ) as Templates;

function render(templates: Templates, signal: AbortSignal) {
  const fragment = (part: Part) => templates[part].content.cloneNode(true) as DocumentFragment;
  const element = <E extends Element = HTMLElement>(part: Part) => templates[part].content.firstElementChild!.cloneNode(true) as E;

  const richText = (into: Element, record: Post['record']) =>
    into.replaceChildren(
      ...segments(record.text, record.facets).map(({ text, href }) => {
        if (!href) return text;
        const link = element<HTMLAnchorElement>('link');
        link.href = href;
        link.textContent = text;
        return link;
      }),
    );

  const card = (part: 'parent' | 'comment', post: Post) => {
    const root = element(part);
    const { author, record } = post;
    const displayName = author.displayName || author.handle;
    const avatar = root.querySelector<HTMLImageElement>('[data-avatar]')!;
    if (author.avatar) Object.assign(avatar, { src: author.avatar, alt: displayName });
    else avatar.remove();
    const name = root.querySelector<HTMLAnchorElement>('[data-name]')!;
    name.href = profileUrl(author.handle);
    name.textContent = displayName;
    root.querySelector('[data-handle]')!.textContent = `@${author.handle}`;
    const date = new Date(record.createdAt);
    const time = root.querySelector('time')!;
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    richText(root.querySelector('[data-text]')!, record);
    return root;
  };

  const counts = ['replyCount', 'repostCount', 'likeCount'] as const;
  const parent = (post: ParentPost) => {
    const root = card('parent', post);
    for (const key of counts) root.querySelector(`[data-count="${key}"]`)!.append(String(post[key]));
    return root;
  };

  const platforms = (header: DocumentFragment, postUri: string) => {
    const group = header.querySelector<HTMLElement>('[data-platforms]')!;
    const link = group.querySelector('a')!;
    const icon = link.querySelector('img')!;
    const toggle = group.querySelector<HTMLButtonElement>('[aria-haspopup]')!;
    const menu = group.querySelector<HTMLElement>('[data-menu]')!;
    const items = [...menu.querySelectorAll<HTMLButtonElement>('[data-platform]')];
    const check = menu.querySelector('svg')!;
    let open = false;

    const show = (value: boolean) => {
      open = value;
      toggle.setAttribute('aria-expanded', String(value));
      menu.hidden = !value;
    };
    const pick = (choice: Platform) => {
      link.href = platformPostUrl(postUri, choice.domain);
      icon.src = choice.favicon;
      for (const item of items) {
        const chosen = item.dataset.platform === choice.key;
        item.style.color = chosen ? 'var(--hp-color-accent)' : 'var(--hp-color-fg-muted)';
        item.style.backgroundColor = chosen ? 'color-mix(in oklab, var(--hp-color-accent) 8%, transparent)' : 'transparent';
        if (chosen) item.append(check);
      }
    };

    pick(preferred());
    toggle.addEventListener('click', () => show(!open), { signal });
    menu.addEventListener(
      'click',
      (event) => {
        const choice = platform((event.target as Element).closest<HTMLElement>('[data-platform]')?.dataset.platform);
        if (!choice) return;
        pick(choice);
        try {
          localStorage.setItem(storageKey, choice.key);
        } catch {}
        show(false);
      },
      { signal },
    );
    window.addEventListener(
      'click',
      (event) => {
        if (open && !group.contains(event.target as Node)) show(false);
      },
      { capture: true, signal },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        if (open && event.key === 'Escape') show(false);
      },
      { signal },
    );
  };

  return {
    error: (retry: () => void) => {
      const error = fragment('error');
      error.querySelector('button')!.addEventListener('click', retry, { signal });
      return [error];
    },
    loaded: (postUri: string, parentPost: ParentPost | null, replies: Reply[]) => {
      const header = fragment('header');
      platforms(header, postUri);
      const nodes: Node[] = [header];
      if (parentPost) nodes.push(parent(parentPost));
      if (replies.length === 0) nodes.push(fragment('empty'));
      else {
        const list = element('list');
        list.append(...replies.map((reply) => card('comment', reply)));
        nodes.push(list);
      }
      return nodes;
    },
  };
}

function mount(section: HTMLElement, signal: AbortSignal) {
  const atUri = section.dataset.atUri;
  if (!atUri) return;
  const view = render(take(section), signal);
  const loading = [...section.childNodes];

  const load = async () => {
    section.replaceChildren(...loading);
    try {
      const { bskyPostRef, parentPost, replies } = await resolveComments(atUri, signal);
      if (signal.aborted) return;
      if (bskyPostRef === null) {
        section.replaceChildren();
        section.hidden = true;
        return;
      }
      section.replaceChildren(...view.loaded(bskyPostRef, parentPost, replies));
    } catch {
      if (!signal.aborted) section.replaceChildren(...view.error(load));
    }
  };
  void load();
}

onPage((signal) => whenVisible('[data-comments]', signal, (section) => mount(section, signal)));
