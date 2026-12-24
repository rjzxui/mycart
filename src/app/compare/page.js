"use client";

import { useCallback, useEffect, useState } from "react";
import Header from "../components/Header";
import { ExternalLink, RefreshCw } from "lucide-react";
import Link from "next/link";
import Image from "next/image";

const money = (value) => value == null ? "Unavailable" : `₹${Number(value).toLocaleString("en-IN")}`;

export default function ComparePage() {
  const [products, setProducts] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("lowest");
  useEffect(() => {
    const initialCategory = new URLSearchParams(window.location.search).get("category");
    if (["keyboards", "peripherals", "audio"].includes(initialCategory)) setCategory(initialCategory);
  }, []);
  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: query, category, sort });
      const response = await fetch(`/api/comparisons?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load comparisons.");
      setProducts(data);
    } catch (reason) { setError(reason.message); }
    finally { setLoading(false); }
  }, [query, category, sort]);
  useEffect(() => {
    const timer = window.setTimeout(() => load(), 180);
    return () => window.clearTimeout(timer);
  }, [load]);

  return <main className="min-h-screen bg-background text-foreground">
    <Header />
    <section className="mx-auto max-w-6xl px-5 py-10">
      <div className="mb-8 flex items-center justify-between gap-4">
        <div><p className="text-sm uppercase tracking-widest text-muted-foreground">India · 16 specialist stores</p><h1 className="mt-2 text-3xl font-semibold">Compare prices</h1></div>
        <button onClick={() => load()} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm"><RefreshCw size={16} /> Refresh</button>
      </div>
      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_190px_190px]">
        <input aria-label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search keyboards, mice, audio…" className="rounded-lg border bg-card px-4 py-3 text-sm" />
        <select aria-label="Filter category" value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-lg border bg-card px-4 py-3 text-sm">
          <option value="">All categories</option><option value="keyboards">Keyboards</option><option value="peripherals">Mice & peripherals</option><option value="audio">Audio</option>
        </select>
        <select aria-label="Sort products" value={sort} onChange={(event) => setSort(event.target.value)} className="rounded-lg border bg-card px-4 py-3 text-sm">
          <option value="lowest">Lowest price first</option><option value="offers">Most store offers</option><option value="name">Product name</option>
        </select>
      </div>
      {loading && <p className="text-muted-foreground">Loading product offers…</p>}
      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">{error}</p>}
      {!loading && !error && products.length === 0 && <p className="rounded-xl border p-8 text-muted-foreground">No products have been added yet. Add product links from a supported store on the home page to start comparing.</p>}
      <div className="grid gap-5">
        {products.map((product) => {
          const offers = Array.isArray(product.offers) ? product.offers : [];
          const cheapest = offers.find((offer) => offer.availability === "in_stock" && Number(offer.price) === Number(product.lowest_available_price));
          return <article key={product.id} className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="flex gap-4 border-b p-5">
              {product.image && <Image src={product.image} alt="" width={80} height={80} unoptimized className="h-20 w-20 rounded-lg object-contain" />}
              <div className="min-w-0"><h2 className="font-semibold"><Link className="hover:underline" href={`/products/${product.id}`}>{product.name}</Link></h2><p className="mt-1 text-sm text-muted-foreground">{[product.brand, product.variant_key !== "default" ? product.variant_key : null].filter(Boolean).join(" · ") || product.model}</p><p className="mt-3 text-sm">Lowest in-stock price: <strong className="text-emerald-700">{money(product.lowest_available_price)}</strong></p><p className="mt-1 text-xs text-muted-foreground">{product.offer_count} store offer{product.offer_count === 1 ? "" : "s"}</p></div>
            </div>
            <div className="divide-y">
              {offers.map((offer) => <div key={`${offer.vendor}-${offer.url}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="font-medium">{offer.vendor}</span>
                <span className={offer === cheapest ? "font-semibold text-emerald-700" : ""}>{money(offer.price)} {offer === cheapest && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-1 text-xs">Lowest available</span>}</span>
                <span className="text-muted-foreground">{offer.availability.replaceAll("_", " ")}</span>
                <a href={offer.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">View store <ExternalLink size={14} /></a>
              </div>)}
            </div>
          </article>;
        })}
      </div>
    </section>
  </main>;
}
