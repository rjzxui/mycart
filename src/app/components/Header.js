"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, ScrollText, Settings, Store, X, ArrowLeftRight, Sun, Moon, Monitor } from 'lucide-react';
import { applyTheme, nextThemeMode, resolveTheme } from "../lib/theme";

const Header = ({ query = null, onQueryChange = null }) => {
  const pathname = usePathname();
  const hasSearch = typeof query === "string" && typeof onQueryChange === "function";
  const [themeMode, setThemeMode] = React.useState("system");
  const [systemDark, setSystemDark] = React.useState(false);

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const syncSystem = () => {
      setSystemDark(media.matches);
      if ((localStorage.getItem("mycart-theme") || "system") === "system") {
        applyTheme("system", { storage: localStorage, documentElement: document.documentElement, systemDark: media.matches });
      }
    };
    syncSystem();
    media.addEventListener?.("change", syncSystem);
    const stored = localStorage.getItem("mycart-theme");
    setThemeMode(["light", "dark", "system"].includes(stored) ? stored : "system");
    return () => media.removeEventListener?.("change", syncSystem);
  }, []);

  const resolvedDark = resolveTheme(themeMode, systemDark) === "dark";
  const cycleTheme = () => {
    const next = nextThemeMode(themeMode);
    setThemeMode(next);
    applyTheme(next, { storage: localStorage, documentElement: document.documentElement, systemDark: window.matchMedia("(prefers-color-scheme: dark)").matches });
  };
  const ThemeIcon = themeMode === "system" ? Monitor : resolvedDark ? Moon : Sun;

  const handleInputChange = (e) => {
    onQueryChange(e.target.value);
  };

  const clearSearch = () => {
    onQueryChange("");
  };

  return (
    <header className="header">
      <Link href="/" className="logo" aria-label="MyCart home">
        <Image className="image" alt="MyCart logo" src="/logo.png" height={26} width={26} />
        MyCart
      </Link>

      {hasSearch ? (
        <div className="search-container">
          <div className="search-bar">
            <Search size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Search items…"
              value={query}
              onChange={handleInputChange}
            />
            {query && (
              <button
                onClick={clearSearch}
                className="search-clear-btn"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="header-spacer" />
      )}

      <nav className="header-nav" aria-label="Primary navigation">
        <button type="button" className="theme-toggle" onClick={cycleTheme} aria-label={`Theme: ${themeMode}. Change theme`} title={`Theme: ${themeMode} (click to cycle)`}>
          <ThemeIcon size={17} aria-hidden="true" />
          <span className="theme-toggle-label">{themeMode}</span>
        </button>
        <Link href="/compare" className={`header-nav-link${pathname === "/compare" ? " header-nav-link--active" : ""}`}>
          <ArrowLeftRight size={15} />
          <span>Compare</span>
        </Link>
        <Link
          href="/supported-sites"
          className={`header-nav-link${pathname === "/supported-sites" ? " header-nav-link--active" : ""}`}
        >
          <Store size={15} />
          <span>Supported</span>
        </Link>
        <Link
          href="/logs"
          className={`header-nav-link${pathname === "/logs" ? " header-nav-link--active" : ""}`}
        >
          <ScrollText size={15} />
          <span>Logs</span>
        </Link>
        <Link
          href="/settings"
          className={`header-nav-link${pathname === "/settings" ? " header-nav-link--active" : ""}`}
        >
          <Settings size={15} />
          <span>Settings</span>
        </Link>
      </nav>
    </header>
  );
};

export default Header;
