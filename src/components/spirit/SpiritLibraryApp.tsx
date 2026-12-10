"use client";

import { useState } from "react";
import Link from "next/link";
import type { ActiveCoverView, RoomCoverPreview } from "@/features/shiori/covers/styles";
import type { SpiritBook, SpiritLibrary, SpiritStatus } from "@/lib/spiritSchema";
import ShioriShelf from "./ShioriShelf";
import ShioriBookDetail from "./ShioriBookDetail";
import SpiritJsonTransfer from "./SpiritJsonTransfer";
import styles from "./SpiritLibraryApp.module.css";
import meditationStyles from "@/features/meditations/styles/meditations.module.css";

type Props = {
  library: SpiritLibrary;
  admin?: boolean;
  localAuthoringEnabled?: boolean;
  showGuide?: boolean;
  privateEnabled?: boolean;
  localStatusPreview?: boolean;
  activeCovers?: Record<string, ActiveCoverView>;
};

/** Shared Shiori reading room; private controls exist only on the authenticated admin route. */
export default function SpiritLibraryApp({ library, admin = false, localAuthoringEnabled = false, showGuide = false, privateEnabled = false, localStatusPreview = false, activeCovers = {} }: Props) {
  // Never reuse admin-private client state when the route switches to public.
  // Reconcile a changed server snapshot before rendering children, not in an effect.
  const [local, setLocal] = useState(() => ({ source: library, snapshot: library }));
  if (local.source !== library) {
    setLocal({ source: library, snapshot: library });
  }
  const canManagePrivate = admin && privateEnabled;
  const viewLibrary = canManagePrivate && local.source === library ? local.snapshot : library;
  const onBookSaved = (id: string, status: SpiritStatus, notes: string) => {
    if (!canManagePrivate) return;
    setLocal((current) => current.source !== library ? current : ({
      ...current, snapshot: { ...current.snapshot, books: current.snapshot.books.map((book) =>
        book.id === id ? { ...book, status, notes: notes || undefined } : book),
      },
    }));
  };
  const onPathSaved = (id: string, change: { progress?: number; comment?: { bookId: string; text: string } }) => {
    const { comment } = change;
    if (!canManagePrivate) return;
    setLocal((current) => current.source !== library ? current : ({
      ...current, snapshot: { ...current.snapshot, paths: current.snapshot.paths?.map((path) =>
        path.id !== id ? path : {
          ...path,
          ...(change.progress !== undefined ? { progress: change.progress } : {}),
          ...(comment ? { items: path.items?.map((item) =>
            item.book_id === comment.bookId
              ? { ...item, comment: comment.text || undefined }
              : item) } : {}),
        }),
      },
    }));
  };
  const [roomPreview,setRoomPreview]=useState<RoomCoverPreview|null>(null);
  const preview=admin?roomPreview:null;
  const [showPreviewFront,setShowPreviewFront]=useState(false);
  const [coverBookId,setCoverBookId]=useState<string|null>(null);
  function editCover(bookId:string){if(admin){setOpenedBookId(null);setCoverBookId(bookId);}}
  const [authoringBookId,setAuthoringBookId]=useState<string|null>(null);
  const [returnBookId,setReturnBookId]=useState<string|null>(null);
  function editBook(bookId:string){if(admin){setReturnBookId(openedBookId?bookId:null);setOpenedBookId(null);setAuthoringBookId(bookId);}}
  const [openedBookId, setOpenedBookId] = useState<string | null>(null);
  const openedBook: SpiritBook | null =
    viewLibrary.books.find((book) => book.id === openedBookId) ?? null;

  return (
    <section data-public-guide={showGuide && !admin ? "true" : undefined} className={`${styles.page} ${styles.pageShelf} ${styles.pagePublic} admin-stack`}>
      {/* Preserve the existing admin navigation. Public navigation lives in the shelf. */}
      {(!showGuide || admin) && <Link href={admin ? "/admin" : "/"} className={`${meditationStyles.backLink} ${styles.shioriBackLink}`} aria-label={admin ? "Vissza az admin főmenübe" : "Vissza a főoldalra"}>
        <span className={meditationStyles.backIcon} aria-hidden="true">‹</span>
        <span className={`${meditationStyles.backLabel} ${styles.shioriBackLabel}`}>vissza</span>
      </Link>}

      {admin && (
        <div className={styles.fabToolbar} role="group" aria-label="Könyvtár admin eszközök">
          <SpiritJsonTransfer key={authoringBookId?`authoring-${authoringBookId}`:coverBookId??"library"} triggerClassName={styles.addFab} initialCoverBookId={coverBookId??undefined} initialAuthoringBookId={authoringBookId??undefined} localAuthoringEnabled={localAuthoringEnabled} onCloseRequest={()=>{setCoverBookId(null);setRoomPreview(null);setAuthoringBookId(null);if(returnBookId)setOpenedBookId(returnBookId);setReturnBookId(null);}} roomPreviewActive={!!preview} onPreviewRoom={p=>{setShowPreviewFront(false);setRoomPreview(p);}} />
        </div>
      )}

      <ShioriShelf
        fullscreen
        publicNavigation={showGuide && !admin}
        showGuide={showGuide && !admin && !openedBook && !preview}
        books={viewLibrary.books}
        paths={viewLibrary.paths ?? []}
        themePills={viewLibrary.thematic_pills}
        tagLabels={viewLibrary.tag_labels ?? {}}
        activeCovers={preview?{...activeCovers,[preview.bookId]:preview.cover}:activeCovers}
        previewBookId={preview?.bookId}
        canManagePrivate={canManagePrivate}
        localStatusPreview={admin && !privateEnabled && localStatusPreview}
        onBookSaved={onBookSaved}
        onPathSaved={onPathSaved}
        onOpenBook={(book) => setOpenedBookId(book.id)}
        onEditCover={admin ? editCover : undefined}
        onEditBook={admin && localAuthoringEnabled ? editBook : undefined}
      />

      {preview && <div className={styles.coverPreviewBanner} role="status"><span>Polcpróba · nem aktivált borító</span><button className={styles.mobileFrontToggle} type="button" onClick={()=>setShowPreviewFront(v=>!v)}>{showPreviewFront?"Gerinc":"Borító"}</button><button type="button" onClick={()=>{setShowPreviewFront(false);setRoomPreview(null);}}>Vissza a Borítóműhelybe</button></div>}
      {preview&&showPreviewFront&&<div className={styles.mobileFrontPreview}><img src={preview.cover.url} alt="Nem aktivált borító előnézete"/></div>}

      {openedBook && !preview && (
        <ShioriBookDetail
          key={openedBook.id}
          initialBook={openedBook}
          activeCovers={activeCovers}
          books={viewLibrary.books}
          themePills={viewLibrary.thematic_pills}
          tagLabels={viewLibrary.tag_labels ?? {}}
          canManagePrivate={canManagePrivate}
          onBookSaved={onBookSaved}
          onEditCover={admin ? editCover : undefined}
          onEditBook={admin && localAuthoringEnabled ? editBook : undefined}
          onClose={() => setOpenedBookId(null)}
        />
      )}
    </section>
  );
}
