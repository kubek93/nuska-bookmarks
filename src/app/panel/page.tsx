import Link from "next/link";
import { requireOwner } from "@/panel/auth";
import { ItemList } from "@/panel/ItemList";
import { countFailedItems, listItems, parseFilters } from "@/panel/items";
import { RetryFailed } from "@/panel/RetryFailed";

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const email = await requireOwner();
  const filters = parseFilters(await searchParams);
  const [items, failed] = await Promise.all([listItems(filters), countFailedItems()]);
  return (
    <main>
      <header className="topbar">
        <h1>Zapisane</h1>
        <nav>
          <Link href="/">Strona publiczna</Link> <Link href="/recipients">Odbiorcy</Link>
        </nav>
        <form method="post" action="/auth/logout">
          <span>{email}</span> <button type="submit">Wyloguj</button>
        </form>
      </header>
      <RetryFailed count={failed} />
      <ItemList items={items} filters={filters} />
    </main>
  );
}
