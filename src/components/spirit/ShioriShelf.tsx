"use client";

import RoomNavigation from "@/components/guide/RoomNavigation";
import RoomCompass from "@/components/guide/RoomCompass";
import { shioriGuideSteps } from "@/components/guide/g04-guide-copy";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BookOpen, Bookmark, Check, Circle, Search, SlidersHorizontal, X, ChevronLeft, ChevronRight, ChevronDown, ArrowLeft, LayoutGrid, AlignJustify } from "lucide-react";
import { ILLUSTRATION_STYLE, FINISHED_STYLE, isLivingStyle, livingEditionCredit, visibleSpineCredit, type ActiveCoverView } from "@/features/shiori/covers/styles";
import type { SpiritBook, SpiritPath, SpiritPill, SpiritStatus } from "@/lib/spiritSchema";
import ShioriPrivatePathPanel from "./ShioriPrivatePathPanel";
import { orderShioriBooks } from "@/lib/shioriCatalog";
import shelfPlan from "./shioriShelves.json";
import styles from "./ShioriShelf.module.css";
import ShioriBookDetail from "./ShioriBookDetail";
import { wholeBookCapacity } from "@/lib/shioriWholeBookPaging";

type Shelf = (typeof shelfPlan.shelves)[number];
type Group = Shelf & { books: SpiritBook[] };
type Collection = { kind: "all" | "category" | "path"; id: string | null };
type FilterGroup = "categories" | "themes" | "tags" | "traditions" | "levels" | "formats" | "languages";
type Filters = Record<FilterGroup, string[]>;
type Props = {
  showGuide?: boolean;
  publicNavigation?: boolean;
  fullscreen?: boolean;
  books: SpiritBook[];
  paths: SpiritPath[];
  themePills: SpiritPill[];
  tagLabels: Record<string, string>;
  onOpenBook: (book: SpiritBook) => void;
  onEditBook?: (bookId: string) => void;
  onEditCover?: (bookId: string) => void;
  previewBookId?: string;
  canManagePrivate?: boolean;
  localStatusPreview?: boolean;
  activeCovers?: Record<string, ActiveCoverView>;
  onBookSaved?: (id: string, status: SpiritStatus, notes: string) => void;
  onPathSaved?: (id: string, change: { progress?: number; comment?: { bookId: string; text: string } }) => void;
};

const EMPTY_FILTERS: Filters = { categories: [], themes: [], tags: [], traditions: [], levels: [], formats: [], languages: [] };
const FILTER_GROUPS: FilterGroup[] = ["categories", "themes", "tags", "traditions", "levels", "formats", "languages"];
const CATEGORIES = shelfPlan.shelves;
const ALL_IDS = new Set(CATEGORIES.flatMap((item) => item.bookIds));
const COLOR = ["#269B81", "#486DB9", "#D35D62", "#E1B647", "#2799A6", "#8C64B7", "#D77E54"];
const COPY = {
  heading: "A k\u00f6nyvt\u00e1r polcai",
  all: "Teljes k\u00f6nyvt\u00e1r",
  topics: "T\u00e9m\u00e1k",
  paths: "Olvas\u00e1si utak",
  search: "Keres\u00e9s \u00e9s sz\u0171r\u00e9s",
  query: "Keres\u00e9s c\u00edmben, szerz\u0151ben, t\u00e9m\u00e1ban\u2026",
  empty: "Ehhez a v\u00e1laszt\u00e1shoz most nincs tal\u00e1lat.",
  back: "Vissza a v\u00e1logat\u00e1shoz",
  clear: "Sz\u0171r\u0151k t\u00f6rl\u00e9se",
  close: "Panel bez\u00e1r\u00e1sa",
  detail: "K\u00f6nyvadatlap",
  returnCover: "Vissza a bor\u00edt\u00f3hoz",
  noSelection: "V\u00e1lassz egy k\u00f6nyvgerincet a polcr\u00f3l.",
  category: "Els\u0151dleges kateg\u00f3ri\u00e1k",
  themes: "R\u00e9szletes t\u00e9m\u00e1k",
  tags: "C\u00edmk\u00e9k",
  traditions: "Trad\u00edci\u00f3k",
  levels: "Olvas\u00e1si szint",
  formats: "Form\u00e1tum",
  languages: "Nyelv",
  short: "R\u00f6vid ismertet\u0151",
  long: "R\u00e9szletes ismertet\u0151",
  recommended: "Kinek aj\u00e1nlott?",
  cautions: "Mire \u00e9rdemes figyelni?",
  related: "Kapcsol\u00f3d\u00f3 k\u00f6nyvek",
  searchResults: "Keres\u00e9si tal\u00e1latok",
  unassigned: "Besorol\u00e1sra v\u00e1r\u00f3 k\u00f6nyvek",
  unknown: "A k\u00f6nyvt\u00e1r jelenleg \u00fcres.",
};

function normalized(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("hu").trim();
}
function pathIds(path: SpiritPath): string[] {
  return path.items?.map((item) => item.book_id) ?? path.book_ids ?? [];
}
function hashId(id: string): number {
  return Array.from(id).reduce((n, char) => (n * 31 + char.charCodeAt(0)) >>> 0, 17);
}
function coverVariant(book: SpiritBook): number {
  const variants = ["pigment", "split_fields", "abstract_mark", "color_rhythm"];
  const edited = variants.indexOf(book.cover_family ?? "");
  return edited >= 0 ? edited : hashId(book.id + ":cover") % 4;
}
function spineVariant(book: SpiritBook): number {
  const variants = ["cloth", "split_band", "paper_label", "soft_patch"];
  const edited = variants.indexOf(book.spine_family ?? "");
  return edited >= 0 ? edited : hashId(book.id + ":spine") % 4;
}
function bookStyle(book: SpiritBook, categoryId: string | null, cover?: ActiveCoverView): CSSProperties {
  const index = CATEGORIES.findIndex((item) => item.id === (book.primary_category_id || categoryId));
  const tone = cover && isLivingStyle(cover.styleVersion) && cover.cloth ? cover.cloth : index < 0 ? "#8b8072" : COLOR[index];
  const hash = hashId(book.id);
  return { "--book-tone": tone, "--book-height": `${82 + hash % 15}%`, ...(cover && isLivingStyle(cover.styleVersion) && cover.text ? {"--living-ink":cover.text,"--living-spine-tone":cover.spineTone??tone} : {}) } as CSSProperties;
}

/** A mobile stack of horizontal book spines, with subtle handmade variation. */
function horizontalBookStyle(book: SpiritBook, categoryId: string | null, cover?:ActiveCoverView): CSSProperties {
  const hash = hashId(book.id + ":horizontal");
  return {
    ...bookStyle(book, categoryId, cover),
    "--mobile-book-width": `${86 + (hash % 11)}%`,
    "--mobile-book-offset": `${((hash >>> 4) % 7) - 3}px`,
    "--mobile-book-height": `${64 + ((hash >>> 9) % 14)}px`,
  } as CSSProperties;
}

const LOCAL_SAMPLE_STATUSES: SpiritStatus[] = ["olvasatlan", "folyamatban", "befejezett", "referencia"];

function coverStatusForBook(book: SpiritBook, canManagePrivate: boolean, localStatusPreview: boolean): SpiritStatus | null {
  if (canManagePrivate) return book.status;
  // Visual-only development sample. It is NOT the user's real reading state.
  if (localStatusPreview) return LOCAL_SAMPLE_STATUSES[hashId(book.id) % LOCAL_SAMPLE_STATUSES.length];
  return null;
}

const STATUS_LABELS: Record<SpiritStatus, string> = {
  olvasatlan: "Olvasatlan",
  folyamatban: "Folyamatban",
  befejezett: "Befejezett",
  referencia: "Referencia",
};

/** The status marker is mounted only on the authenticated admin book cover. */
function PrivateCoverStatus({ status }: { status: SpiritStatus }) {
  const Icon = status === "folyamatban" ? BookOpen
    : status === "befejezett" ? Check
    : status === "referencia" ? Bookmark : Circle;
  return (
    <span className={styles.coverStatus} data-status={status} aria-hidden="true">
      <Icon size={15} strokeWidth={2.1} />
    </span>
  );
}

/** Independent load state: a failed thumbnail does not invalidate the full front. */
function MobileCoverFace({ book, cover, categoryId }: { book: SpiritBook; cover?: ActiveCoverView; categoryId: string | null }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const credit = visibleSpineCredit(livingEditionCredit(book), ILLUSTRATION_STYLE);
  const src = cover?.thumbnailUrl ?? cover?.url;
  return (
    <>
      {(!loaded || failed || !src) && <span className={`${styles.gridFallback} ${styles[`coverFamily${coverVariant(book)}`]}`} style={bookStyle(book, categoryId)}>
        {credit && <span className={styles.gridFallbackAuthor}>{credit}</span>}
        <strong>{book.title}</strong>
        <span className={styles.gridFallbackOrnament} aria-hidden="true" />
      </span>}
      {src && !failed && <img className={styles.gridFront} data-loaded={loaded ? "true" : "false"} src={src} alt="" loading="lazy" decoding="async" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
    </>
  );
}

export default function ShioriShelf({ showGuide = false, publicNavigation = false, fullscreen = false, books, paths, themePills, tagLabels, onOpenBook, onEditCover, onEditBook, previewBookId, canManagePrivate = false, localStatusPreview = false, activeCovers = {}, onBookSaved, onPathSaved }: Props) {
  const [mobile, setMobile] = useState(false);
  const [mobileCoverGrid, setMobileCoverGrid] = useState(true);
  const showMobileGrid = mobile && mobileCoverGrid;
  const [loadedCover, setLoadedCover] = useState<string | null>(null);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const [collection, setCollection] = useState<Collection>({ kind: "all", id: null });
  const [navTab, setNavTab] = useState<"categories" | "paths">("categories");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [spinePage, setSpinePage] = useState(0);
  const [spinesPerPage, setSpinesPerPage] = useState(10);
  const [desktopStripWidth, setDesktopStripWidth] = useState("100%");
  const [mobileBooksPerPage, setMobileBooksPerPage] = useState(4);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [filterPanel, setFilterPanel] = useState(false);
  const [detailStack, setDetailStack] = useState<string[]>([]);
  const guideScopeRef = useRef<HTMLElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const spineFrameRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const mobileViewportRef = useRef<HTMLDivElement>(null);
  const mobileListScroll = useRef(0);
  const mobileSelectedRowRef = useRef<HTMLButtonElement>(null);
  const mobileSwipeStartY = useRef<number | null>(null);
  const mobileSwipeAt = useRef<number | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const desktopFilterRef = useRef<HTMLButtonElement>(null);
  const browseSnapshot = useRef<{ selectedId: string | null; spinePage: number; mobileY: number } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!filterPanel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFilterPanel(false);
        (mobile ? filterTriggerRef : desktopFilterRef).current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filterPanel, mobile]);

  const groups = useMemo(() => {
    const byId = new Map(books.map((book) => [book.id, book]));
    const result: Group[] = CATEGORIES.map((shelf) => ({
      ...shelf,
      books: orderShioriBooks(shelf.bookIds.flatMap((id) => {
        const book = byId.get(id);
        return book ? [book] : [];
      })),
    }));
    const unassigned = books.filter((book) => !ALL_IDS.has(book.id));
    if (unassigned.length) {
      result.push({
        id: "unassigned", title: COPY.unassigned, description: "", featured: "",
        color: "#788580", themeHints: [], bookIds: unassigned.map((book) => book.id),
        books: orderShioriBooks(unassigned),
      });
    }
    return result;
  }, [books]);

  const sortedAll = useMemo(() => orderShioriBooks(books), [books]);
  const byId = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const groupByBook = useMemo(() => {
    const map = new Map<string, string>();
    groups.forEach((group) => group.books.forEach((book) => map.set(book.id, group.id)));
    return map;
  }, [groups]);
  const collectionBooks = useMemo(() => {
    if (collection.kind === "all") return sortedAll;
    if (collection.kind === "category") return groups.find((g) => g.id === collection.id)?.books ?? [];
    const path = paths.find((p) => p.id === collection.id);
    if (!path) return [];
    return orderShioriBooks(pathIds(path).flatMap((id) => {
      const book = byId.get(id);
      return book ? [book] : [];
    }));
  }, [collection, sortedAll, groups, paths, byId]);

  const previewGroup=previewBookId?groups.find(g=>g.books.some(book=>book.id===previewBookId)):undefined;
  const searchActive = !previewBookId && (Boolean(query.trim()) || FILTER_GROUPS.some((key) => filters[key].length > 0));
  const shownBooks = useMemo(() => {
    if(previewGroup) return previewGroup.books;
    if (!searchActive) return collectionBooks;
    const needle = normalized(query);
    return sortedAll.filter((book) => {
      const labelText = book.themes.map((slug) => themePills.find((pill) => pill.slug === slug)?.label ?? slug);
      const tags = (book.tags ?? []).map((tag) => tagLabels[tag] ?? tag);
      const content = normalized([book.title, book.author, livingEditionCredit(book), book.publisher, book.translator, book.original_title, book.isbn, book.year, book.summary_short, book.summary_long ?? "", ...labelText, ...tags].join(" "));
      if (needle && !content.includes(needle)) return false;
      const values: Record<FilterGroup, string[]> = {
        categories: [book.primary_category_id || groupByBook.get(book.id) || ""],
        themes: book.themes, tags: book.tags ?? [], traditions: [book.tradition],
        levels: [book.level], formats: [book.format], languages: [book.language],
      };
      return FILTER_GROUPS.every((key) => filters[key].length === 0 || filters[key].some((value) => values[key].includes(value)));
    });
  }, [previewGroup, searchActive, collectionBooks, sortedAll, query, filters, themePills, tagLabels, groupByBook]);

  // Size both carousels from the UNRESTRICTED parent, never from their already
  // quantized content. This avoids a ResizeObserver feedback loop and cut books.
  useLayoutEffect(() => {
    const frame = spineFrameRef.current;
    const deck = deckRef.current;
    if (mobile || !frame || !deck) return;
    const measure = () => {
      const computed = getComputedStyle(deck);
      const padding = (parseFloat(computed.paddingLeft) || 0) + (parseFloat(computed.paddingRight) || 0);
      const gap = parseFloat(computed.columnGap) || 4;
      const firstSpine = deck.querySelector<HTMLButtonElement>(`button.${styles.spine}`);
      const spineWidth = firstSpine?.getBoundingClientRect().width || Math.min(50, Math.max(33, window.innerWidth * .0315));
      const wholeSpines = wholeBookCapacity(frame.clientWidth, spineWidth, gap, padding);
      setSpinesPerPage(wholeSpines);
      setDesktopStripWidth(`${wholeSpines * spineWidth + (wholeSpines - 1) * gap + padding}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [mobile, shownBooks.length]);

  // Observe the free viewport, not the quantized scrolling list: no resize loop.
  // The list shows a whole number of 86px slots, while native touch/wheel
  // momentum and CSS scroll snapping preserve the original rolling feeling.
  useLayoutEffect(() => {
    const viewport = mobileViewportRef.current;
    if (!mobile || showMobileGrid || !viewport) return;
    const measure = () => {
      if (viewport.clientHeight <= 0) return;
      setMobileBooksPerPage(wholeBookCapacity(viewport.clientHeight, 86, 4, 10));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [mobile, showMobileGrid]);

  // The actual shelf is used for preview, but selection/filter state is not changed.
  useLayoutEffect(()=>{
    if(!previewBookId)return;
    const scroller=mobile?listRef.current:deckRef.current;if(!scroller)return;
    const left=scroller.scrollLeft,top=scroller.scrollTop;
    const frame=requestAnimationFrame(()=>scroller.querySelector('[data-cover-preview="true"]')?.scrollIntoView({block:"nearest",inline:"center"}));
    return ()=>{cancelAnimationFrame(frame);scroller.scrollLeft=left;scroller.scrollTop=top;};
  },[previewBookId,mobile]);

  const maxSpineStart = Math.max(0, shownBooks.length - spinesPerPage);
  const activeSpineStart = Math.min(spinePage, maxSpineStart);
  const scrollSpines = (direction: number, count: number) => {
    const deck = deckRef.current;
    if (!deck) return;
    const gap = parseFloat(getComputedStyle(deck).columnGap) || 4;
    const spine = deck.querySelector<HTMLButtonElement>(`button.${styles.spine}`);
    const step = (spine?.getBoundingClientRect().width || 50) + gap;
    deck.scrollBy({ left: direction * count * step, behavior: "smooth" });
  };

  const current = shownBooks.find((book) => book.id === (previewBookId??selectedId)) ?? null;
  const currentLiving = !!current && isLivingStyle(activeCovers[current.id]?.styleVersion) && !failedCovers.includes(activeCovers[current.id].revisionId);
  const currentCoverStatus = current && !previewBookId ? coverStatusForBook(current, canManagePrivate, localStatusPreview) : null;
  const detailBook = !previewBookId && detailStack.length ? byId.get(detailStack[0]) ?? null : null;
  const currentPath = paths.find((path) => path.id === collection.id);
  const currentGroup = previewGroup ?? groups.find((group) => group.id === collection.id);
  const heading = previewGroup ? previewGroup.title : searchActive ? COPY.searchResults : collection.kind === "all" ? COPY.all : collection.kind === "path" ? (currentPath?.title ?? COPY.paths) : (currentGroup?.title ?? COPY.all);
  const colorIndex = collection.kind === "category" ? CATEGORIES.findIndex((g) => g.id === collection.id) : -1;
  const palette = colorIndex < 0 ? "#74877c" : COLOR[colorIndex];
  const stageStyle = { "--category-accent": palette } as CSSProperties;

  const chooseCollection = (next: Collection) => {
    setCollection(next);
    setSelectedId(null);
    setSpinePage(0);
    if (deckRef.current) deckRef.current.scrollLeft = 0;
    listRef.current?.scrollTo({ top: 0 });
    setDetailStack([]);
    setQuery("");
    setFilters(EMPTY_FILTERS);
    browseSnapshot.current = null;
    setFilterPanel(false);
  };
  const rememberBrowse = () => {
    if (!searchActive && !browseSnapshot.current) {
      browseSnapshot.current = { selectedId, spinePage: activeSpineStart, mobileY: listRef.current?.scrollTop ?? 0 };
    }
  };
  const changeQuery = (next: string) => {
    if (!next.trim() && FILTER_GROUPS.every((key) => filters[key].length === 0) && browseSnapshot.current) {
      backToBrowse();
      return;
    }
    if (next.trim()) rememberBrowse();
    setSpinePage(0);
    if (deckRef.current) deckRef.current.scrollLeft = 0;
    listRef.current?.scrollTo({ top: 0 });
    setQuery(next);
  };
  const changeFilter = (key: FilterGroup, value: string) => {
    rememberBrowse();
    setSpinePage(0);
    if (deckRef.current) deckRef.current.scrollLeft = 0;
    listRef.current?.scrollTo({ top: 0 });
    setFilters((currentFilters) => ({
      ...currentFilters,
      [key]: currentFilters[key].includes(value)
        ? currentFilters[key].filter((item) => item !== value)
        : [...currentFilters[key], value],
    }));
  };
  const backToBrowse = () => {
    const snapshot = browseSnapshot.current;
    setQuery("");
    setFilters(EMPTY_FILTERS);
    setSelectedId(snapshot?.selectedId ?? null);
    setSpinePage(snapshot?.spinePage ?? 0);
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = snapshot?.mobileY ?? 0;
      const deck = deckRef.current;
      if (deck && snapshot) {
        const gap = parseFloat(getComputedStyle(deck).columnGap) || 4;
        const spine = deck.querySelector<HTMLButtonElement>(`button.${styles.spine}`);
        deck.scrollLeft = snapshot.spinePage * ((spine?.getBoundingClientRect().width || 50) + gap);
      }
    });
    setDetailStack([]);
    setFilterPanel(false);
    browseSnapshot.current = null;
  };
  const openBook = (book: SpiritBook, clickAt: number) => {
    if (mobile) {
      // The browser may synthesize a click after a swipe: never open that book.
      if (mobileSwipeAt.current !== null && clickAt - mobileSwipeAt.current < 450) return;
      mobileListScroll.current = listRef.current?.scrollTop ?? 0;
      setSelectedId(book.id);
      setDetailStack([book.id]);
    } else onOpenBook(book);
  };
  const toggleMobileView = () => {
    const list = listRef.current;
    const top = list?.getBoundingClientRect().top ?? 0;
    const first = Array.from(list?.querySelectorAll<HTMLElement>("[data-mobile-book-id]") ?? []).find(item => item.getBoundingClientRect().bottom > top);
    const anchorId = first?.dataset.mobileBookId;
    setMobileCoverGrid(value => !value);
    requestAnimationFrame(() => {
      const target = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-mobile-book-id]") ?? []).find(item => item.dataset.mobileBookId === anchorId);
      if (target) target.scrollIntoView({ block: "start", inline: "nearest" });
    });
  };
  const closeMobileBook = () => {
    setDetailStack([]);
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = mobileListScroll.current;
      mobileSelectedRowRef.current?.focus({ preventScroll: true });
    });
  };
  const selectBook = (book: SpiritBook) => {
    setSelectedId(book.id);
    setDetailStack([]);
  };
  const filterOptions: Record<FilterGroup, { value: string; label: string }[]> = {
    categories: groups.map((g) => ({ value: g.id, label: g.title })),
    themes: themePills.map((t) => ({ value: t.slug, label: t.label })),
    tags: Object.entries(tagLabels).map(([value, label]) => ({ value, label })),
    traditions: [...new Set(books.map((book) => book.tradition))].map((v) => ({ value: v, label: v })),
    levels: [...new Set(books.map((book) => book.level))].map((v) => ({ value: v, label: v })),
    formats: [...new Set(books.map((book) => book.format))].map((v) => ({ value: v, label: v })),
    languages: [...new Set(books.map((book) => book.language))].map((v) => ({ value: v, label: v })),
  };
  const activeFilterChips = FILTER_GROUPS.flatMap((key) =>
    filters[key].map((value) => ({
      key,
      value,
      label: filterOptions[key].find((option) => option.value === value)?.label ?? value,
    })),
  );
  const closeFilters = () => {
    setFilterPanel(false);
    (mobile ? filterTriggerRef : desktopFilterRef).current?.focus();
  };

  return (
    <section ref={guideScopeRef} className={`${styles.shell} ${fullscreen ? styles.fullscreen : ""} ${detailBook ? styles.mobileDetailOpen : ""}`} style={stageStyle} aria-label={COPY.heading} inert={!!previewBookId}>
      {publicNavigation && <RoomNavigation room="shiori" compass={showGuide && !filterPanel && !detailBook && !previewBookId ? <RoomCompass roomName="Shiori" palette="shiori" placement="inline" steps={shioriGuideSteps} scopeRef={guideScopeRef} /> : undefined} />}
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.brandSeal} aria-hidden="true" />
          <h1>Shiori <span>{COPY.heading}</span></h1>
        </div>
        <div className={styles.desktopSearch} data-guide-anchor="shiori-desktop-search">
          <label className={styles.searchInput}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.visuallyHidden}>{COPY.query}</span>
            <input type="search" value={query} onChange={(e) => changeQuery(e.target.value)} placeholder={COPY.query} />
          </label>
          <button type="button" ref={desktopFilterRef} className={styles.searchFilterButton} onClick={() => setFilterPanel(true)} aria-label="Szűrők megnyitása" aria-expanded={filterPanel}>
            <SlidersHorizontal size={17} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className={styles.room}>
        <aside className={styles.wall} aria-label="Shiori navigation">
          <div className={styles.wallHeader}>
            <div className={styles.wallHeaderBrand}>
              <span className={styles.brandSeal} aria-hidden="true" />
              <div className={styles.wallHeaderText}>
                <span className={styles.wallHeaderEyebrow}>Könyvtár</span>
                <strong>Shiori</strong>
              </div>
            </div>
          </div>
          <div data-guide-anchor="shiori-collections" className={styles.wallTabs} role="tablist" aria-label="Shiori collection type">
            <button type="button" role="tab" aria-selected={navTab === "categories"} onClick={() => setNavTab("categories")}>{COPY.topics}</button>
            <button type="button" role="tab" aria-selected={navTab === "paths"} onClick={() => setNavTab("paths")}>{COPY.paths}</button>
          </div>
          <div className={styles.wallRows}>
            {navTab === "categories" ? (
              <>
                <button type="button" className={`${styles.wallRow} ${!searchActive && collection.kind === "all" ? styles.wallRowActive : ""}`} onClick={() => chooseCollection({ kind: "all", id: null })} aria-current={!searchActive && collection.kind === "all" ? "true" : undefined}>
                  <span>{COPY.all}</span><span className={styles.wallCount}>{books.length}</span><span className={styles.neutralDot} />
                </button>
                {groups.map((group) => (
                  <button key={group.id} type="button" className={`${styles.wallRow} ${!searchActive && collection.kind === "category" && collection.id === group.id ? styles.wallRowActive : ""}`} onClick={() => chooseCollection({ kind: "category", id: group.id })} aria-current={!searchActive && collection.kind === "category" && collection.id === group.id ? "true" : undefined}>
                    <span>{group.title}</span><span className={styles.wallCount}>{group.books.length}</span><span className={styles.categoryDot} style={{ background: COLOR[CATEGORIES.findIndex((c) => c.id === group.id)] ?? "#87918b" }} />
                  </button>
                ))}
              </>
            ) : (
              paths.map((path) => (
                <button key={path.id} type="button" className={`${styles.wallRow} ${!searchActive && collection.kind === "path" && collection.id === path.id ? styles.wallRowActive : ""}`} onClick={() => chooseCollection({ kind: "path", id: path.id })} aria-current={!searchActive && collection.kind === "path" && collection.id === path.id ? "true" : undefined}>
                  <span>{path.title}</span><span className={styles.wallCount}>{new Set(pathIds(path).filter((id) => byId.has(id))).size}</span><span className={styles.neutralDot} />
                </button>
              ))
            )}
          </div>
        </aside>

        <div className={styles.mainArea}>
          <div className={styles.sectionHeading}>
            <div className={styles.sectionName}><span className={styles.eyebrow}>Shiori / {shownBooks.length}</span><h2>{heading}</h2></div>
            <div className={styles.headingActions}>
              {searchActive && <button type="button" onClick={backToBrowse} className={styles.restoreButton}><ArrowLeft size={16} aria-hidden="true" />{COPY.back}</button>}
            </div>
          </div>
          {canManagePrivate && collection.kind === "path" && currentPath && onPathSaved && (
            <ShioriPrivatePathPanel key={currentPath.id} path={currentPath} books={books} onSaved={onPathSaved} />
          )}
          <div className={styles.desktopStage}>
            {shownBooks.length === 0 ? (
              <div className={styles.empty}><BookOpen size={27} /><p>{COPY.empty}</p></div>
            ) : (
              <>
                <div data-guide-anchor="shiori-spines" className={styles.spineFrame} ref={spineFrameRef}>
                  <div className={styles.spines} ref={deckRef} style={{ "--desktop-spine-strip-width": desktopStripWidth } as CSSProperties} role="group" tabIndex={0} aria-label="Könyvgerincek"
                    onScroll={(event) => {
                      const deck = event.currentTarget;
                      const gap = parseFloat(getComputedStyle(deck).columnGap) || 4;
                      const spine = deck.querySelector<HTMLButtonElement>(`button.${styles.spine}`);
                      const step = (spine?.getBoundingClientRect().width || 50) + gap;
                      setSpinePage(Math.min(maxSpineStart, Math.max(0, Math.round(deck.scrollLeft / step))));
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "ArrowRight") { event.preventDefault(); scrollSpines(1, 1); }
                      if (event.key === "ArrowLeft") { event.preventDefault(); scrollSpines(-1, 1); }
                    }}>
                  {shownBooks.map((book) => {
                    const active = current?.id === book.id;
                    const cover=activeCovers[book.id];
                    const living=cover && isLivingStyle(cover.styleVersion) && !failedCovers.includes(cover.revisionId) ? cover : undefined;
              const spineCredit=visibleSpineCredit(cover && !living ? book.author_display_short ?? book.author : livingEditionCredit(book),living?.styleVersion);
                    return (
                      <button key={book.id} data-cover-preview={previewBookId===book.id?"true":undefined} type="button" data-guide-anchor="shiori-book" className={`${styles.spine} ${active ? styles.spineSelected : ""} ${living ? styles.livingSpine : styles[`spineFamily${spineVariant(book)}`]}`} style={bookStyle(book, groupByBook.get(book.id) ?? null,living)} aria-pressed={active} aria-label={`${book.author} - ${book.title}`} title={`${book.author}: ${book.title}`} onClick={() => selectBook(book)} onDoubleClick={() => onOpenBook(book)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onOpenBook(book); } }}>
                        {spineCredit&&<span className={styles.spineAuthor}>{spineCredit}</span>}<span className={styles.spineTitle}>{book.title}</span>{living && <span className={styles.livingSpineMark} aria-hidden="true"/>}
                      </button>
                    );
                  })}
                  </div>
                  {maxSpineStart > 0 && <nav className={styles.spinePager} aria-label="Könyvgerincek lapozása">
                    <button type="button" disabled={activeSpineStart === 0} aria-label="Előző könyvek" onClick={() => scrollSpines(-1, spinesPerPage)}><ChevronLeft size={16} aria-hidden="true" /></button>
                    <button type="button" disabled={activeSpineStart >= maxSpineStart} aria-label="Következő könyvek" onClick={() => scrollSpines(1, spinesPerPage)}><ChevronRight size={16} aria-hidden="true" /></button>
                    <span className={styles.visuallyHidden} aria-live="polite">{activeSpineStart + 1}–{Math.min(activeSpineStart + spinesPerPage, shownBooks.length)}. könyv a {shownBooks.length} közül</span>
                  </nav>}
                </div>
                <div className={`${styles.featured} ${current && activeCovers[current.id] && !failedCovers.includes(activeCovers[current.id].revisionId) ? styles.featuredActive : ""}`}>
                  {current ? (
                    <>
                    <button type="button" data-guide-anchor="shiori-cover" className={`${styles.bookCover} ${activeCovers[current.id] && !failedCovers.includes(activeCovers[current.id].revisionId) ? styles.bookCoverActive : styles[`coverFamily${coverVariant(current)}`]} ${currentLiving ? styles.livingCover : ""} ${currentLiving && activeCovers[current.id]?.styleVersion===ILLUSTRATION_STYLE ? styles.illustrationCover : ""} ${currentLiving && activeCovers[current.id]?.styleVersion===FINISHED_STYLE && loadedCover===activeCovers[current.id].revisionId ? styles.finishedCover : ""}`} style={bookStyle(current, groupByBook.get(current.id) ?? null, currentLiving ? activeCovers[current.id] : undefined)} onClick={() => onOpenBook(current)} aria-label={`${COPY.detail}: ${current.title}${canManagePrivate ? ` · Olvasottság: ${STATUS_LABELS[current.status]}` : localStatusPreview ? " · Helyi státuszikon-minta, nem valódi olvasottság" : ""}`} title={canManagePrivate ? `Olvasottság: ${STATUS_LABELS[current.status]}` : localStatusPreview ? "Helyi státuszikon-minta, nem valódi olvasottság" : undefined}>
                      {currentCoverStatus && !currentLiving && <PrivateCoverStatus status={currentCoverStatus} />}
                      {activeCovers[current.id] && !failedCovers.includes(activeCovers[current.id].revisionId) && <img className={`${styles.activeCoverImage} ${loadedCover === activeCovers[current.id].revisionId ? styles.activeCoverImageLoaded : ""}`} src={activeCovers[current.id].url} alt="" onLoad={() => setLoadedCover(activeCovers[current.id].revisionId)} onError={() => setFailedCovers(ids => [...ids, activeCovers[current.id].revisionId])} />}
                      {(!activeCovers[current.id] || failedCovers.includes(activeCovers[current.id].revisionId) || loadedCover !== activeCovers[current.id].revisionId) && <>
                        <span className={styles.coverArt} aria-hidden="true"><span className={styles.coverArtDetail}/></span>
                        <span className={styles.coverAuthor}>{activeCovers[current.id]?.styleVersion && !isLivingStyle(activeCovers[current.id].styleVersion) ? current.author_display_short ?? current.author : livingEditionCredit(current)}</span>
                        <strong className={styles.coverTitle}>{current.title}</strong>
                        <span className={styles.coverTagline}>{(current.cover_tag_ids?.length ? current.cover_tag_ids : current.tags ?? []).slice(0, 2).map((tag) => tagLabels[tag] ?? tag).join(" · ")}</span>
                      </>}
                    </button>
                    {currentLiving && currentCoverStatus && <div className={styles.coverMetaStatus}><PrivateCoverStatus status={currentCoverStatus}/></div>}
                    {activeCovers[current.id] && !failedCovers.includes(activeCovers[current.id].revisionId) && <small className={currentLiving ? styles.visuallyHidden : styles.interpretationNote}>Shiori-borítóértelmezés</small>}
                    {onEditCover && !previewBookId && <button className={styles.editCover} type="button" onClick={()=>onEditCover(current.id)}>Borítóműhely</button>}
                    </>
                  ) : (
                    <div className={styles.stageRest} aria-label="Nincs kiválasztott könyv">
                      <BookOpen size={42} strokeWidth={1.2} aria-hidden="true" />
                      <p>Válassz egy könyvet</p>
                      <span>Kattints egy gerincre</span>
                    </div>
                  )}
                </div>
                <div className={styles.woodShelf} aria-hidden="true" />
              </>
            )}
          </div>

          <div className={`${styles.mobileTop} ${detailBook ? styles.mobileTopExpanded : ""}`}>
            {detailBook && (
              <ShioriBookDetail
                key={detailBook.id}
                embedded
                initialBook={detailBook}
                activeCovers={activeCovers}
                books={books}
                themePills={themePills}
                tagLabels={tagLabels}
                canManagePrivate={canManagePrivate}
                onBookSaved={onBookSaved}
                onEditCover={onEditCover}
                onEditBook={onEditBook}
                onClose={closeMobileBook}
              />
            )}
          </div>
          <div className={styles.mobileViewport} ref={mobileViewportRef}>
          {showMobileGrid && <div className={styles.gridHeading}><span>Shiori · {shownBooks.length} kötet</span><strong>{heading}</strong></div>}
          <div data-guide-anchor="shiori-mobile-list" className={styles.mobileList} ref={listRef} role="list" tabIndex={0} data-cover-grid={showMobileGrid ? "true" : undefined} aria-label={showMobileGrid ? "A válogatás borítói" : "A válogatás fekvő könyvei"}
            style={{ "--mobile-whole-height": `${mobileBooksPerPage * 86 + (mobileBooksPerPage - 1) * 4 + 10}px` } as CSSProperties}
            onTouchStart={(event) => { mobileSwipeStartY.current = event.touches[0]?.clientY ?? null; }}
            onTouchMove={(event) => {
              const from = mobileSwipeStartY.current;
              const to = event.touches[0]?.clientY;
              if (from !== null && to !== undefined && Math.abs(from - to) > 10) mobileSwipeAt.current = event.timeStamp;
            }}
            onTouchEnd={(event) => {
              const from = mobileSwipeStartY.current;
              const to = event.changedTouches[0]?.clientY;
              mobileSwipeStartY.current = null;
              if (from !== null && to !== undefined && Math.abs(from - to) > 10) mobileSwipeAt.current = event.timeStamp;
            }}>
            {shownBooks.length === 0 && <p className={styles.mobileEmpty}>{COPY.empty}</p>}
            {shownBooks.map((book) => {
              const status = coverStatusForBook(book, canManagePrivate, localStatusPreview);
              const cover=activeCovers[book.id];
              const living=cover && isLivingStyle(cover.styleVersion) && !failedCovers.includes(cover.revisionId) ? cover : undefined;
              const spineCredit=visibleSpineCredit(cover && !living ? book.author_display_short ?? book.author : livingEditionCredit(book),living?.styleVersion);
              return (
                <div className={styles.mobileBookItem} role="listitem" key={book.id} data-mobile-book-id={book.id}>
                  {showMobileGrid ? <button
                    ref={selectedId === book.id ? mobileSelectedRowRef : undefined}
                    data-cover-preview={previewBookId===book.id?"true":undefined}
                    type="button"
                    data-guide-anchor="shiori-mobile-book"
                    className={styles.gridBook}
                    onClick={(event) => openBook(book, event.timeStamp)}
                    aria-label={`${COPY.detail}: ${book.author} – ${book.title}${canManagePrivate ? ` · Olvasottság: ${STATUS_LABELS[book.status]}` : status ? " · Helyi státuszikon-minta, nem valódi olvasottság" : ""}`}
                  >
                    <MobileCoverFace key={`${book.id}:${cover?.revisionId ?? "fallback"}:${cover?.thumbnailUrl ?? cover?.url ?? ""}`} book={book} cover={cover} categoryId={groupByBook.get(book.id) ?? null} />
                    {status && !previewBookId && <PrivateCoverStatus status={status} />}
                  </button> : <button
                    ref={selectedId === book.id ? mobileSelectedRowRef : undefined}
                    data-cover-preview={previewBookId===book.id?"true":undefined}
                    type="button"
                    data-guide-anchor="shiori-mobile-book"
                    className={`${styles.spine} ${styles.mobileSpine} ${living ? styles.livingSpine : styles[`spineFamily${spineVariant(book)}`]} ${status ? styles.mobileSpineHasStatus : ""}`}
                    style={horizontalBookStyle(book, groupByBook.get(book.id) ?? null,living)}
                    onClick={(event) => openBook(book, event.timeStamp)}
                    aria-label={`${COPY.detail}: ${book.author} – ${book.title}${canManagePrivate ? ` · Olvasottság: ${STATUS_LABELS[book.status]}` : status ? " · Helyi státuszikon-minta, nem valódi olvasottság" : ""}`}
                    title={`${book.author}: ${book.title}`}
                  >
                    {spineCredit&&<span className={styles.spineAuthor}>{spineCredit}</span>}
                    <span className={styles.spineTitle}>{book.title}</span>{living && <span className={styles.livingSpineMark} aria-hidden="true"/>}
                    {status && !previewBookId && <PrivateCoverStatus status={status} />}
                  </button>}
                </div>
              );
            })}
          </div>
          </div>
          <footer className={styles.footer}>
            {mobile && <button className={styles.mobileViewToggle} type="button" aria-label={mobileCoverGrid ? "Váltás gerincnézetre" : "Váltás borítópolcra"} onClick={toggleMobileView}>{mobileCoverGrid ? <AlignJustify size={19} aria-hidden="true" /> : <LayoutGrid size={19} aria-hidden="true" />}<span>{mobileCoverGrid ? "Gerincek" : "Borítók"}</span></button>}
            <button data-guide-anchor="shiori-mobile-search" className={styles.mobileFilterButton} ref={filterTriggerRef} type="button" onClick={() => setFilterPanel(true)}><Search size={18} aria-hidden="true" />{COPY.search}</button>
          </footer>
        </div>
      </div>

      {filterPanel && <div className={styles.filterBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) closeFilters(); }}>
        <div className={styles.filterDialog} role="dialog" aria-modal="true" aria-labelledby="shiori-filter-title">
          <div className={styles.filterTop}>
            <div className={styles.filterTitleBlock}>
              <span className={styles.filterOverline}>Shiori · Könyvtár</span>
              <h2 id="shiori-filter-title">{COPY.search}</h2>
            </div>
            <button type="button" className={styles.filterClose} onClick={closeFilters} aria-label={COPY.close}><X size={20} aria-hidden="true" /></button>
          </div>
          <div className={styles.filterBody}>
            <label className={styles.filterSearch}>
              <Search size={18} aria-hidden="true" />
              <span className={styles.visuallyHidden}>{COPY.query}</span>
              <input type="search" autoFocus value={query} onChange={(event) => changeQuery(event.target.value)} placeholder={COPY.query} />
            </label>
            <div className={styles.filterSummary} role="status" aria-live="polite">
              <strong>{shownBooks.length} könyv</strong>
              <span>{searchActive ? "felel meg a feltételeknek" : "az aktuális válogatásban"}</span>
            </div>
            {activeFilterChips.length > 0 && (
              <div className={styles.filterActiveChips} aria-label="Aktív szűrők">
                {activeFilterChips.map(({ key, value, label }) => (
                  <button type="button" key={`${key}:${value}`} onClick={() => changeFilter(key, value)} aria-label={`${label} szűrő eltávolítása`} title={`${label} eltávolítása`}>
                    <span>{label}</span><X size={13} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <div className={styles.mobileCollections}>
              <h3>{COPY.topics}</h3>
              <button type="button" onClick={() => chooseCollection({ kind: "all", id: null })}>{COPY.all} ({books.length})</button>
              {groups.map((group) => <button type="button" key={group.id} onClick={() => chooseCollection({ kind: "category", id: group.id })}>{group.title} ({group.books.length})</button>)}
              <h3>{COPY.paths}</h3>
              {paths.map((path) => <button type="button" key={path.id} onClick={() => chooseCollection({ kind: "path", id: path.id })}>{path.title}</button>)}
            </div>
            <div className={styles.filterGroups}>
              {FILTER_GROUPS.map((key) => (
                <details key={key} className={styles.filterGroup}>
                  <summary>
                    <span>{key === "categories" ? COPY.category : key === "themes" ? COPY.themes : key === "tags" ? COPY.tags : key === "traditions" ? COPY.traditions : key === "levels" ? COPY.levels : key === "formats" ? COPY.formats : COPY.languages}</span>
                    {filters[key].length > 0 && <span className={styles.filterGroupCount}>{filters[key].length}</span>}
                    <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <div className={styles.filterChoices}>
                    {filterOptions[key].map((option) => <label key={option.value} className={styles.choice}>
                      <input type="checkbox" checked={filters[key].includes(option.value)} onChange={() => changeFilter(key, option.value)} />
                      <span>{option.label}</span>
                    </label>)}
                  </div>
                </details>
              ))}
            </div>
          </div>
          <div className={styles.filterActions}>
            <div className={styles.filterSecondaryActions}>
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} disabled={activeFilterChips.length === 0}>{COPY.clear}</button>
              {searchActive && <button type="button" onClick={backToBrowse}>{COPY.back}</button>}
            </div>
            <button type="button" className={styles.filterShowResults} onClick={closeFilters}>Könyvek megtekintése <span>{shownBooks.length}</span></button>
          </div>
        </div>
      </div>}
    </section>
  );
}
