import { useUi } from '@/store/ui';

export function ComingSoon({ title }: { title: string }) {
  const go = useUi((s) => s.go);
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <h2>{title}</h2>
      <p className="muted">{'// TODO: this room is still under construction.'}</p>
      <div>
        <button className="btn" onClick={() => go('menu')}>
          ← Back to menu
        </button>
      </div>
    </div>
  );
}
