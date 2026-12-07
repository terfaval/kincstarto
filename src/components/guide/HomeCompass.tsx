"use client";

import { ChevronRight, Compass, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { homeGuideCopy as copy, type HomeGuideRoom } from "./home-guide-copy";
import styles from "./home-compass.module.css";

export default function HomeCompass({ rooms }: { rooms: readonly HomeGuideRoom[] }) {
  const [step, setStep] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const dialogId = useId();
  const count = copy.titles.length;

  function focusStep() {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    titleRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (dialogRef.current?.open) focusStep();
  }, [step]);

  function openGuide() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    setStep(0);
    dialog.showModal();
    focusStep();
  }

  function closeGuide() {
    dialogRef.current?.close();
  }

  return (
    <>
      <button
        ref={triggerRef}
        className={styles.trigger}
        type="button"
        aria-label="Iránytű – A Kincstartóról"
        aria-haspopup="dialog"
        aria-controls={dialogId}
        title="Iránytű"
        onClick={openGuide}
      >
        <Compass size={24} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <dialog
        ref={dialogRef}
        id={dialogId}
        className={styles.dialog}
        aria-labelledby={titleId}
        onClose={() => {
          if (!dialogRef.current?.open) triggerRef.current?.focus({ preventScroll: true });
        }}
      >
        <div className={styles.header}>
          <span className={styles.eyebrow}><Compass size={18} strokeWidth={1.5} aria-hidden="true" /> Iránytű</span>
          <span className={styles.stepCount} aria-label={`${step + 1}. lépés a ${count} lépésből`}>{step + 1} / {count}</span>
          <button type="button" className={styles.close} aria-label="Iránytű bezárása" onClick={closeGuide}>
            <X size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <div ref={bodyRef} className={styles.body}>
          <h2 ref={titleRef} id={titleId} tabIndex={-1} className={styles.title}>{copy.titles[step]}</h2>
          {step === 0 && <p>{copy.introduction}</p>}
          {step === 1 && copy.philosophy.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {step === 2 && (
            <>
              <p>{copy.roomsIntroduction}</p>
              <ul className={styles.rooms}>
                {rooms.map((room) => {
                  const content = (
                    <>
                      <span className={styles.kanji} lang="ja">{room.kanji}</span>
                      <span className={styles.roomCopy}>
                        <span className={styles.roomName}>{room.title}</span>
                        <span id={`${dialogId}-${room.key}-description`}>{copy.rooms[room.key]}</span>
                        {!room.href && <span className={styles.pending}>Készülő tér</span>}
                      </span>
                      {room.href && <ChevronRight className={styles.arrow} size={16} aria-hidden="true" />}
                    </>
                  );
                  return (
                    <li key={room.key}>
                      {room.href ? (
                        <Link
                          className={styles.roomLink}
                          href={room.href}
                          aria-label={`${room.title} megnyitása`}
                          aria-describedby={`${dialogId}-${room.key}-description`}
                          onNavigate={closeGuide}
                        >
                          {content}
                        </Link>
                      ) : <div className={styles.roomRow}>{content}</div>}
                    </li>
                  );
                })}
              </ul>
              <p className={styles.closing}>{copy.closing}</p>
            </>
          )}
        </div>
        <div className={styles.footer}>
          {step > 0 && <button type="button" className={styles.back} onClick={() => setStep((current) => Math.max(0, current - 1))}>Vissza</button>}
          <button
            type="button"
            className={styles.next}
            onClick={() => step === count - 1 ? closeGuide() : setStep((current) => Math.min(count - 1, current + 1))}
          >
            {step === count - 1 ? "Bezárás" : "Tovább"}
          </button>
        </div>
      </dialog>
    </>
  );
}
