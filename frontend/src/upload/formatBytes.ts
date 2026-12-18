const oneDecimal = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

/** "640 B", "12 kB", "27,4 MB". Binary multiples, as file managers show them. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${oneDecimal.format(bytes / (1024 * 1024))} MB`;
}
