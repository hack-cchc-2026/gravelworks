export type SourceItem = { code: string; name: string; value: string };

/** The works a number comes from, always visible next to it: code, and the figure each one gave. */
export function Sources({ label, items }: { label: string; items: SourceItem[] }) {
  return (
    <p className="gw-comp__sources gw-muted">
      <span className="gw-comp__sources-label">{label}:</span>{' '}
      {items.map((item, index) => (
        <span key={item.code} className="gw-comp__source" title={item.name}>
          {item.code} {item.value}
          {index < items.length - 1 ? ' · ' : ''}
        </span>
      ))}
    </p>
  );
}
