import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postRetryFailed } from "@/app/panel/retry-failed/route";
import { countFailedItems } from "@/panel/items";
import { RetryFailed } from "@/panel/RetryFailed";
import { groupByDigestDay, listPublicItems } from "@/public/browse";
import { reopenFailedItems } from "@/retry";
import { clearItems, getItem, insertLinkItem, waitUntilSummarized } from "./items";
import { fxtwitterAnswers, network, openrouterAnswers } from "./network";
import { formRequest, sessionCookiesFor } from "./session";

const post = (n: number) => `https://x.com/jack/status/${n}`;
const FAILED = { status: "failed" as const, attempts: 3, error: "OpenRouter 404" };

async function retryFailed(cookies = sessionCookiesFor(process.env.OWNER_EMAIL!)) {
  return postRetryFailed(formRequest("/panel/retry-failed", {}, await cookies));
}

describe("POST /panel/retry-failed", () => {
  beforeEach(async () => {
    await clearItems();
    network.use(fxtwitterAnswers("text-only"), openrouterAnswers());
  });

  it("reads every Failed Item again, also those out of attempts and more than run at once", async () => {
    const ids = await Promise.all([20, 21, 22, 23, 24].map((n) => insertLinkItem(post(n), FAILED)));

    const res = await retryFailed();

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${process.env.PANEL_URL}/panel`);
    await waitUntilSummarized();
    for (const id of ids) expect(await getItem(id)).toMatchObject({ status: "done", attempts: 1, error: null });
  });

  it("keeps each Item on the day it was saved, not the day its Summary was written", async () => {
    const saved = { saved_at: "2026-12-14T10:00:00+00:00", digest_day: "2026-12-14" };
    const id = await insertLinkItem(post(20), { ...FAILED, ...saved });
    // 01:30 in Warsaw still belongs to the Digest Day that is ending.
    const night = { saved_at: "2026-12-09T00:30:00+00:00", digest_day: "2026-12-08" };
    const nightId = await insertLinkItem(post(21), { ...FAILED, ...night });

    await retryFailed();
    await waitUntilSummarized();

    expect(await getItem(id)).toMatchObject({ status: "done", ...saved });
    expect(await getItem(nightId)).toMatchObject({ status: "done", ...night });
    const sections = groupByDigestDay(await listPublicItems());
    expect(sections.map(({ digestDay, items }) => [digestDay, items.map((item) => item.id)])).toEqual([
      ["2026-12-14", [id]],
      ["2026-12-08", [nightId]],
    ]);
  });

  it("leaves done and Pending Items alone", async () => {
    const done = await insertLinkItem(post(20), { status: "done", attempts: 1, title: "Gotowe" });
    const pending = await insertLinkItem(post(21));

    await retryFailed();

    expect(await getItem(done)).toMatchObject({ status: "done", attempts: 1, title: "Gotowe" });
    expect(await getItem(pending)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("ends Failed again, with the new error, when a source still cannot be read", async () => {
    network.use(fxtwitterAnswers("not-found"));
    const id = await insertLinkItem(post(20), FAILED);

    await retryFailed();
    await waitUntilSummarized();

    const item = await getItem(id);
    expect(item).toMatchObject({ status: "failed", attempts: 1 });
    expect(item.error).toContain("FxTwitter");
  });

  it("hands each Item out once when the button is pressed twice", async () => {
    const id = await insertLinkItem(post(20), FAILED);

    const [first, second] = await Promise.all([reopenFailedItems(), reopenFailedItems()]);

    expect([...first, ...second]).toEqual([id]);
  });

  it("refuses anyone but the Owner", async () => {
    const id = await insertLinkItem(post(20), FAILED);

    expect((await retryFailed(Promise.resolve([]))).status).toBe(401);
    expect((await retryFailed(sessionCookiesFor("stranger@example.com"))).status).toBe(401);
    expect((await getItem(id)).status).toBe("failed");
  });
});

describe("RetryFailed", () => {
  beforeEach(clearItems);

  it("shows how many Items are Failed and the button, or nothing when there is none", async () => {
    expect(renderToStaticMarkup(<RetryFailed count={await countFailedItems()} />)).toBe("");

    await insertLinkItem(post(20), FAILED);
    await insertLinkItem(post(21));

    const html = renderToStaticMarkup(<RetryFailed count={await countFailedItems()} />);
    expect(html).toMatch(/<form[^>]*action="\/panel\/retry-failed" method="post"/);
    expect(html).toContain("Nie odczytano: 1");
  });
});
