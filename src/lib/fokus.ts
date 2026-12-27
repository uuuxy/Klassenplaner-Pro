/** Setzt den Fokus einen Eintrag weiter oder zurück. Nach dem letzten kommt wieder der erste. */
export function wandere(ziele: HTMLElement[], um: 1 | -1) {
    const hier = ziele.indexOf(document.activeElement as HTMLElement);
    // Steht er noch auf keinem, beginnt es am jeweiligen Ende.
    ziele.at(hier < 0 ? Math.min(0, um) : (hier + um) % ziele.length)?.focus();
}

/** Für alles, was aufgeht: Der Fokus geht hinein, und nach dem Schließen steht er wieder dort, wo er vorher war. */
export function holeFokus(knoten: HTMLElement) {
    const vorher = document.activeElement as HTMLElement | null;
    (knoten.querySelector<HTMLElement>('[data-fokus]') ?? knoten).focus();
    return {
        destroy() {
            // Neben einem Seitenblatt lässt sich weiterarbeiten. Wer das tut, wird nicht zurückgeholt.
            const jetzt = document.activeElement;
            if (!jetzt || jetzt === document.body || knoten.contains(jetzt)) vorher?.focus({ preventScroll: true });
        }
    };
}
