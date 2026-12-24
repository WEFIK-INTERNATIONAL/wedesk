import { randomInt } from "node:crypto";
import { and, asc, eq, max } from "drizzle-orm";
import { getDb, logos, services, shops, type Service, type Shop } from "./db/index.ts";

export async function findShop(slug: string): Promise<Shop | null> {
  const db = await getDb();
  const [shop] = await db.select().from(shops).where(eq(shops.slug, slug));
  return shop ?? null;
}

type ShopPatch = Partial<Omit<Shop, "id" | "ownerId" | "slug" | "createdAt" | "logoVersion">>;
export async function updateShop(shopId: string, patch: ShopPatch) {
  const db = await getDb();
  await db.update(shops).set(patch).where(eq(shops.id, shopId));
}

/**
 * ponytail: logos live in Postgres. They are shrunk to about 20 KB in the browser and cached for a year,
 * so a second, public bucket is not worth having until there are many thousands of shops.
 */
export async function saveLogo(shopId: string, logo: { type: "png" | "jpg"; bytes: Uint8Array } | null) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    if (logo) await tx.insert(logos).values({ shopId, ...logo }).onConflictDoUpdate({ target: logos.shopId, set: logo });
    else await tx.delete(logos).where(eq(logos.shopId, shopId));
    await tx
      .update(shops)
      // Part of the picture's address. Drawn and not counted, because a count starts over when a logo is removed.
      .set({ logoVersion: logo ? randomInt(1, 2 ** 31) : null })
      .where(eq(shops.id, shopId));
  });
}

export async function getLogo(slug: string) {
  const db = await getDb();
  const [logo] = await db
    .select({ type: logos.type, bytes: logos.bytes })
    .from(logos)
    .innerJoin(shops, eq(shops.id, logos.shopId))
    .where(eq(shops.slug, slug));
  return logo ?? null;
}

// ---------------------------------------------------------------- services

export async function listServices(shopId: string, onlyActive = false): Promise<Service[]> {
  const db = await getDb();
  return db
    .select()
    .from(services)
    .where(and(eq(services.shopId, shopId), onlyActive ? eq(services.active, true) : undefined))
    .orderBy(asc(services.position), asc(services.name));
}

export async function getService(shopId: string, serviceId: string): Promise<Service | null> {
  const db = await getDb();
  const [service] = await db.select().from(services).where(and(eq(services.id, serviceId), eq(services.shopId, shopId)));
  return service ?? null;
}

type ServiceFields = Pick<Service, "name" | "category" | "about" | "documents" | "govtFee" | "shopFee" | "feeFrom" | "duration" | "officialUrl">;

/** New services go to the end of the list. */
export async function addServices(shopId: string, list: Partial<ServiceFields>[]) {
  if (!list.length) return;
  const db = await getDb();
  const [last] = await db.select({ at: max(services.position) }).from(services).where(eq(services.shopId, shopId));
  await db.insert(services).values(list.map((s, i) => ({ name: "", ...s, shopId, position: (last?.at ?? 0) + 1 + i })));
}

export async function updateService(shopId: string, serviceId: string, patch: Partial<ServiceFields & { active: boolean }>) {
  const db = await getDb();
  // Customers see this date next to the fees. Hiding or showing a service does not make its details newer.
  const updatedAt = "name" in patch ? new Date() : undefined;
  await db.update(services).set({ ...patch, updatedAt }).where(and(eq(services.id, serviceId), eq(services.shopId, shopId)));
}

export async function deleteService(shopId: string, serviceId: string) {
  const db = await getDb();
  await db.delete(services).where(and(eq(services.id, serviceId), eq(services.shopId, shopId)));
}

/** Swaps a service with its neighbour. Renumbers the whole short list, which also heals any gaps. */
export async function moveService(shopId: string, serviceId: string, step: -1 | 1) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const list = await tx
      .select({ id: services.id })
      .from(services)
      .where(eq(services.shopId, shopId))
      .orderBy(asc(services.position), asc(services.name))
      .for("update");
    const from = list.findIndex((s) => s.id === serviceId);
    const to = from + step;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to]!, list[from]!];
    for (const [position, s] of list.entries()) await tx.update(services).set({ position }).where(eq(services.id, s.id));
  });
}
