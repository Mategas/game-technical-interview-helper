import { useEffect, useId, useRef, useState } from 'react';

type MermaidApi = typeof import('mermaid').default;
let mermaidPromise: Promise<MermaidApi> | null = null;

function getMermaid(): Promise<MermaidApi> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'dark',
        fontFamily: 'JetBrains Mono, monospace',
        themeVariables: {
          background: '#12131c',
          primaryColor: '#222536',
          primaryBorderColor: '#41a6f6',
          primaryTextColor: '#e6eaf2',
          lineColor: '#94b0c2',
          secondaryColor: '#29366f',
          tertiaryColor: '#1a1c2c',
        },
      });
      return mermaid;
    });
  }
  return mermaidPromise;
}

/** Extracts the Mermaid node id ("A" in `A[Label]`) from a rendered node element. */
export function nodeIdOf(el: Element): string | null {
  const dataId = el.getAttribute('data-id');
  if (dataId) return dataId;
  const m = /^(?:.*-)?flowchart-(.+)-\d+$/.exec(el.id);
  return m ? m[1]! : null;
}

interface Props {
  source: string;
  /** Makes nodes clickable (diagram review). */
  onNodeClick?: (nodeId: string) => void;
  selectedNodes?: readonly string[];
  correctNodes?: readonly string[];
  wrongNodes?: readonly string[];
}

export function MermaidDiagram({
  source,
  onNodeClick,
  selectedNodes = [],
  correctNodes = [],
  wrongNodes = [],
}: Props) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = useRef<HTMLDivElement>(null);
  // Keyed by source so a stale render is never shown for a new diagram.
  const [rendered, setRendered] = useState<{ source: string; svg?: string; error?: string }>({
    source: '',
  });
  const svg = rendered.source === source ? (rendered.svg ?? null) : null;
  const error = rendered.source === source ? (rendered.error ?? null) : null;
  const clickRef = useRef(onNodeClick);
  useEffect(() => {
    clickRef.current = onNodeClick;
  });

  useEffect(() => {
    let alive = true;
    getMermaid()
      .then((mermaid) => mermaid.render(`mmd-${reactId}`, source))
      .then(({ svg: out }) => alive && setRendered({ source, svg: out }))
      .catch(
        (e: unknown) =>
          alive && setRendered({ source, error: e instanceof Error ? e.message : String(e) }),
      );
    return () => {
      alive = false;
    };
  }, [source, reactId]);

  // Wire up node interaction and state classes after each render.
  useEffect(() => {
    const root = ref.current;
    if (!root || !svg) return;
    const nodes = [...root.querySelectorAll('g.node')];
    const cleanups: (() => void)[] = [];
    const interactive = Boolean(onNodeClick);
    for (const el of nodes) {
      const id = nodeIdOf(el);
      if (!id) continue;
      el.classList.toggle('mmd-selected', selectedNodes.includes(id));
      el.classList.toggle('mmd-correct', correctNodes.includes(id));
      el.classList.toggle('mmd-wrong', wrongNodes.includes(id));
      if (!interactive) {
        el.classList.remove('mmd-clickable');
        ['tabindex', 'role', 'aria-pressed'].forEach((a) => el.removeAttribute(a));
        continue;
      }
      el.classList.add('mmd-clickable');
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-pressed', String(selectedNodes.includes(id)));
      el.setAttribute('data-node-id', id);
      const onClick = () => clickRef.current?.(id);
      const onKey = (e: Event) => {
        const k = (e as KeyboardEvent).key;
        if (k === 'Enter' || k === ' ') {
          e.preventDefault();
          onClick();
        }
      };
      el.addEventListener('click', onClick);
      el.addEventListener('keydown', onKey);
      cleanups.push(() => {
        el.removeEventListener('click', onClick);
        el.removeEventListener('keydown', onKey);
      });
    }
    return () => cleanups.forEach((c) => c());
  }, [svg, selectedNodes, correctNodes, wrongNodes, onNodeClick]);

  if (error) {
    return (
      <div className="callout callout--bad">
        <p className="small">Couldn&apos;t draw this diagram ({error}). Source:</p>
        <pre className="small">{source}</pre>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={`mermaid-box ${onNodeClick ? 'mermaid-box--interactive' : ''}`}
      data-testid="mermaid"
      // Mermaid output is sanitised (securityLevel: 'strict').
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    >
      {svg ? undefined : <p className="dim small">drawing diagram…</p>}
    </div>
  );
}
