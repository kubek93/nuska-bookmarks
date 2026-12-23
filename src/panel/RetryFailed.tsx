/** Reads every Failed Item again in one go. Nothing to show when there is none. */
export function RetryFailed({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <form method="post" action="/panel/retry-failed" className="retry-failed">
      <span>Nie odczytano: {count}</span>
      <button type="submit">Odczytaj wszystkie ponownie</button>
    </form>
  );
}
