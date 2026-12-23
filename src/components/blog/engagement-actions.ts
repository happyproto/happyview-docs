import type { Agent } from '@atproto/api';
import type { BrowserOAuthClient, OAuthSession } from '@atproto/oauth-client-browser';
import { onVisible, toast } from '@happyview/design-system/behaviors';

type Action = 'recommend' | 'subscribe';

interface Auth {
  client: BrowserOAuthClient | null;
  session: OAuthSession | null;
}

const actions = {
  recommend: {
    collection: 'site.standard.graph.recommend',
    field: 'document',
    idle: 'Recommend',
    done: 'Recommended',
    added: 'Recommended!',
    removed: 'Recommendation removed',
    prompt: 'recommend this article',
  },
  subscribe: {
    collection: 'site.standard.graph.subscription',
    field: 'publication',
    idle: 'Subscribe',
    done: 'Subscribed',
    added: 'Subscribed to updates',
    removed: 'Unsubscribed',
    prompt: 'subscribe for updates',
  },
} as const satisfies Record<Action, Record<string, string>>;

const isAction = (value: string | undefined): value is Action => value === 'recommend' || value === 'subscribe';

const signIn = async (): Promise<Auth> => {
  let client: BrowserOAuthClient | null = null;
  try {
    const { getOAuthClient } = await import('../../lib/atproto-oauth');
    client = await getOAuthClient();
    const result = await client.init();
    return { client, session: result?.session ?? null };
  } catch {
    return { client, session: null };
  }
};

const agentFor = async (session: OAuthSession): Promise<Agent> => {
  const { Agent } = await import('@atproto/api');
  return new Agent(session);
};

// The URI of the reader's record that points at `target`, if they have one.
async function findRecord(agent: Agent, did: string, action: Action, target: string, signal?: AbortSignal) {
  const { collection, field } = actions[action];
  try {
    const { data } = await agent.com.atproto.repo.listRecords({ repo: did, collection, limit: 100 }, { signal });
    return data.records.find((record) => record.value[field] === target)?.uri ?? null;
  } catch {
    return null;
  }
}

function mount(root: HTMLElement, auth: Auth, signal: AbortSignal) {
  const targets: Record<Action, string | undefined> = {
    recommend: root.dataset.documentUri,
    subscribe: root.dataset.publicationUri,
  };
  const template = (name: string) => root.querySelector<HTMLTemplateElement>(`template[data-template="${name}"]`)!.content;

  const row = root.querySelector<HTMLElement>('[data-row]')!;
  const controls = template('controls').cloneNode(true) as DocumentFragment;
  const buttons = new Map<Action, { button: HTMLButtonElement; label: HTMLElement }>();
  for (const button of controls.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    const action = button.dataset.action;
    if (isAction(action)) buttons.set(action, { button, label: button.querySelector('[data-label]')! });
  }
  const logout = controls.querySelector<HTMLButtonElement>('[data-logout]')!;

  const login = root.querySelector<HTMLElement>('[data-login]')!;
  const panel = login.firstElementChild as HTMLElement;
  const prompt = login.querySelector<HTMLElement>('[data-prompt]')!;
  const form = login.querySelector('form')!;
  const input = form.querySelector('input')!;
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const cancel = form.querySelector<HTMLButtonElement>('[data-cancel]')!;
  const alert = template('error').firstElementChild!.cloneNode(true) as HTMLElement;

  let session = auth.session;
  const done: Record<Action, boolean> = { recommend: false, subscribe: false };
  let loading: Action | null = null;
  let failed: Action | null = null;
  let pending: Action | null = null;
  let trigger: HTMLElement | null = null;
  let open = false;
  let submitting = false;
  let focusFrame = 0;
  let failTimer: ReturnType<typeof setTimeout> | undefined;
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(focusFrame);
    clearTimeout(failTimer);
  });

  const paint = () => {
    for (const [action, { button, label }] of buttons) {
      const { idle, done: doneLabel } = actions[action];
      const error = failed === action;
      const on = done[action];
      button.disabled = loading === action;
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('hv-button--danger', error);
      label.textContent = error ? 'Failed' : loading === action ? 'Saving...' : on ? doneLabel : idle;
    }
    logout.hidden = !session;
  };

  const fail = (action: Action) => {
    failed = action;
    clearTimeout(failTimer);
    failTimer = setTimeout(() => {
      failed = null;
      paint();
    }, 3000);
  };

  const perform = async (current: OAuthSession, action: Action) => {
    const target = targets[action];
    if (!target) return;
    const { collection, field, added, removed } = actions[action];
    loading = action;
    paint();
    try {
      const agent = await agentFor(current);
      const existing = await findRecord(agent, current.did, action, target);
      if (existing) {
        await agent.com.atproto.repo.deleteRecord({ repo: current.did, collection, rkey: existing.slice(existing.lastIndexOf('/') + 1) });
        done[action] = false;
        toast(removed);
      } else {
        await agent.com.atproto.repo.createRecord({
          repo: current.did,
          collection,
          record: { $type: collection, [field]: target, createdAt: new Date().toISOString() },
        });
        done[action] = true;
        toast(added);
      }
    } catch (err) {
      console.error(`Failed to ${action}:`, err);
      fail(action);
    } finally {
      loading = null;
      paint();
    }
  };

  const setError = (message: string) => {
    input.setAttribute('aria-invalid', String(Boolean(message)));
    if (message) {
      alert.textContent = message;
      input.setAttribute('aria-describedby', alert.id);
      if (!alert.isConnected) form.append(alert);
    } else {
      input.removeAttribute('aria-describedby');
      alert.remove();
    }
  };

  const syncSubmit = () => {
    submit.disabled = !input.value.trim() || submitting;
  };

  const show = (value: boolean) => {
    open = value;
    login.toggleAttribute('data-open', value);
    panel.inert = !value;
    for (const control of [input, submit, cancel]) control.tabIndex = value ? 0 : -1;
    prompt.textContent = `Sign in with your atproto account to ${actions[pending ?? 'recommend'].prompt}.`;
    cancelAnimationFrame(focusFrame);
    if (value) focusFrame = requestAnimationFrame(() => input.focus());
  };

  const close = () => {
    pending = null;
    show(false);
    trigger?.focus();
  };

  for (const [action, { button }] of buttons) {
    button.addEventListener(
      'click',
      () => {
        if (session) return void perform(session, action);
        pending = action;
        trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        show(true);
      },
      { signal },
    );
  }

  logout.addEventListener(
    'click',
    async () => {
      if (!session || !auth.client) return;
      await auth.client.revoke(session.did);
      session = null;
      auth.session = null;
      done.recommend = false;
      done.subscribe = false;
      paint();
    },
    { signal },
  );

  input.addEventListener(
    'input',
    () => {
      if (alert.isConnected) setError('');
      syncSubmit();
    },
    { signal },
  );

  form.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault();
      const handle = input.value.trim();
      if (!handle) return;
      if (!handle.includes('.') && !handle.startsWith('did:')) {
        setError('Enter a full handle (e.g. yourname.bsky.social) or a DID.');
        return;
      }
      setError('');
      submitting = true;
      syncSubmit();
      let failure: string | undefined;
      if (auth.client) {
        try {
          await auth.client.signInRedirect(handle, { state: location.href });
        } catch {
          failure = "Couldn't start sign-in. Check the handle and your connection, then try again.";
        }
      }
      submitting = false;
      syncSubmit();
      if (failure) setError(failure);
    },
    { signal },
  );

  cancel.addEventListener('click', close, { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (open && event.key === 'Escape') close();
    },
    { signal },
  );

  paint();
  row.replaceChildren(controls);

  if (session) {
    const { did } = session;
    void agentFor(session).then((agent) => {
      for (const action of buttons.keys()) {
        const target = targets[action];
        if (!target) continue;
        void findRecord(agent, did, action, target, signal).then((uri) => {
          if (signal.aborted) return;
          done[action] = uri !== null;
          paint();
        });
      }
    });
  }
}

// One sign-in check per page, shared by the page's sets of controls.
const auths = new WeakMap<HTMLElement, Promise<Auth>>();
const authFor = (page: HTMLElement) => {
  const auth = auths.get(page) ?? signIn();
  auths.set(page, auth);
  return auth;
};

onVisible('[data-engagement]', (root) => {
  if (!(root instanceof HTMLElement)) return;
  const controller = new AbortController();
  void authFor(document.body).then((auth) => {
    if (!controller.signal.aborted) mount(root, auth, controller.signal);
  });
  return () => controller.abort();
});
