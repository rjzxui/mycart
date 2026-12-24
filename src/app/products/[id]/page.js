"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Header from "../../components/Header";
import Image from "next/image";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ExternalLink } from "lucide-react";

const formatPrice = (value) => value == null ? "Unavailable" : `₹${Number(value).toLocaleString("en-IN")}`;

export default function ProductPage({ params }) {
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch(`/api/products/${params.id}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Product could not be loaded.");
        if (active) setProduct(data);
      })
      .catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [params.id]);

  const historyDates = [...new Set((product?.history || []).map((entry) => entry.date))];
  const vendors = [...new Set((product?.history || []).map((entry) => entry.vendor))];
  const chartData = historyDates.map((date) => {
    const point = { date: new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { month: "short", day: "numeric" }) };
    for (const entry of product.history.filter((row) => row.date === date)) point[entry.vendor] = Number(entry.price);
    return point;
  });
  const colors = ["#0f766e", "#7c3aed", "#ea580c", "#2563eb", "#be123c", "#4d7c0f"];

  return <main className="min-h-screen bg-background text-foreground">
    <Header />
    <section className="mx-auto max-w-5xl px-5 py-8">
      <Link href="/compare" className="text-sm text-muted-foreground hover:underline">← Back to comparisons</Link>
      {error && <p role="alert" className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">{error}</p>}
      {!product && !error && <p className="mt-6 text-muted-foreground">Loading product details…</p>}
      {product && <>
        <div className="mt-5 flex flex-wrap items-center gap-5 rounded-2xl border bg-card p-6">
          {product.image && <Image src={product.image} alt="" width={128} height={128} unoptimized className="h-32 w-32 rounded-xl object-contain" />}
          <div><p className="text-xs uppercase tracking-widest text-muted-foreground">{product.category}</p><h1 className="mt-1 text-2xl font-semibold">{product.name}</h1><p className="mt-2 text-sm text-muted-foreground">{[product.brand, product.variant_key !== "default" ? product.variant_key : null].filter(Boolean).join(" · ")}</p><p className="mt-3 text-lg font-semibold text-emerald-700">Lowest available: {formatPrice(product.offers.find((offer) => offer.availability === "in_stock")?.price)}</p></div>
        </div>
        <section className="mt-6 rounded-2xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Store prices</h2>
          {product.offers.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No store offers have been collected yet.</p> : <div className="mt-3 divide-y">
            {product.offers.map((offer, index) => <div key={offer.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <span className="font-medium">{offer.vendor}</span><strong className={index === 0 && offer.availability === "in_stock" ? "text-emerald-700" : ""}>{formatPrice(offer.price)}</strong><span className="text-muted-foreground">{offer.availability.replaceAll("_", " ")}</span><a href={offer.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Visit store <ExternalLink size={14} /></a>
            </div>)}
          </div>}
        </section>
        <section className="mt-6 rounded-2xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Price history</h2>
          {!chartData.length ? <p className="mt-3 text-sm text-muted-foreground">Price history will appear after the next daily snapshot.</p> : <div className="mt-4 h-72 w-full"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{ top: 10, right: 20, left: 12, bottom: 5 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" /><YAxis tickFormatter={(value) => `₹${Number(value).toLocaleString("en-IN")}`} width={85} /><Tooltip formatter={(value) => formatPrice(value)} contentStyle={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--text-primary)" }} labelStyle={{ color: "var(--text-primary)" }} itemStyle={{ color: "var(--text-secondary)" }} /><Legend />{vendors.map((vendor, index) => <Line key={vendor} type="monotone" dataKey={vendor} stroke={colors[index % colors.length]} connectNulls dot={false} />)}</LineChart></ResponsiveContainer></div>}
        </section>
      </>}
    </section>
  </main>;
}
