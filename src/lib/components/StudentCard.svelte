<script lang="ts">
    import type { Student } from '../types';
    import { sindGetrennt, type Wunschstand } from '../algorithm/wunschstand';
    import { uiState, domainState } from '../state/index';
    import { beginneZiehen } from '../state/ziehen';
    import { musikprofil } from '../algorithm/klassen';

    /**
     * `detail` ist die Karte des gewählten Kindes neben der Übersicht: Sie steht für sich,
     * alles ist ohne Überfahren zu sehen, und die ID bleibt der Zeile im Board. Bewusst dieselbe
     * Komponente mit einer Eigenschaft statt einer zweiten Karte: Zwei Fassungen desselben Inhalts
     * sind in diesem Projekt schon dreimal auseinandergelaufen.
     */
    let { student, detail = false }: { student: Student; detail?: boolean } = $props();

    // Am iPad gibt es kein Überfahren, deshalb lässt sich die Bemerkung auf der Karte aufklappen.
    let showBemerkung = $state(false);

    /** Es läuft eine Suche, und dieses Kind ist nicht gemeint. */
    let suchtAnderes = $derived(!uiState.passt(student.fullname));

    let hasConflict = $derived(domainState.hasConflict(student));
    let [w1Stand, w2Stand, w3Stand] = $derived(domainState.wunschstand(student));

    // Gewarnt wird nur, wenn wenigstens ein Wunsch hätte aufgehen können. Waren alle von
    // vornherein unmöglich, erklären das die Marken an den Wunschzeilen, und der Balken
    // würde der Verteilung ein Versagen vorwerfen, das keines ist.
    let ohneWunsch = $derived(domainState.istOhneWunsch(student));
    let schlossHinweis = $derived(student.isLocked ? 'Fixierung aufheben' : 'In dieser Klasse fixieren, auch beim Neuwürfeln');

    const HERVORHEBUNG = {
        selbst: 'ring-2 ring-md-primary',
        wunsch: 'ring-2 ring-md-erfolg bg-md-erfolg-container',
        trennung: 'ring-2 ring-md-error bg-md-error-container'
    };
    let hervorgehoben = $derived.by(() => {
        if (detail) return '';
        if (uiState.searchHighlightedStudentId === student.id) return 'ring-2 ring-md-primary bg-md-primary-container';
        const beziehung = domainState.beziehung(student);
        return beziehung ? HERVORHEBUNG[beziehung] : '';
    });

    /**
     * Warum ein Wunsch nicht aufgehen kann: kurz für die Karte, ausführlich für den Titel.
     *
     * Ohne den Grund stünde dort nur ein Strich, und niemand wüsste, warum. Beim
     * Musikprofil ist es besonders wenig offensichtlich: Beide Kinder sind am Gymnasium,
     * aber die Bläserklasse ist ein ganzer Klassenverband, da kann der Freund ohne
     * Instrument nicht mit hinein.
     */
    function hinderungsgrund(name: string): { kurz: string; grund: string } {
        const imZweig = domainState.studentByFormAndLowerName.get(student.schulform + '|' + name.toLowerCase());
        if (imZweig && sindGetrennt(student, imZweig)) {
            return { kurz: 'zugleich Trennung', grund: `Unmöglich: Von ${name} soll dieses Kind zugleich getrennt sein.` };
        }
        if (imZweig) {
            const ziel = (s: Student) => musikprofil(s, domainState.selectedProfile?.id) ?? 'eine gemischte Klasse';
            return { kurz: 'anderes Musikprofil', grund: `Unmöglich: ${name} gehört in ${ziel(imZweig)}, dieses Kind in ${ziel(student)}.` };
        }
        const partner = domainState.studentByLowerName.get(name.toLowerCase());
        if (student.schulform === 'schwebend' || partner?.schulform === 'schwebend') {
            return { kurz: 'Zweig steht nicht fest', grund: 'Noch nicht zu entscheiden: Der Zweig eines der beiden Kinder steht nicht fest.' };
        }
        return { kurz: 'anderer Zweig', grund: `Unmöglich: Das Wunschkind ist im Zweig ${domainState.zweige[partner?.schulform === 'R' ? 'R' : 'H']}.` };
    }

    /** Woher das Kind kommt und was es mitbringt, in einer Zeile. Nichts davon ist ein Signal, also bleibt es grau. */
    let angaben = $derived.by(() => {
        const profil = domainState.selectedProfile;
        const merkmale = profil?.id === 'j5'
            ? ((profil.tags ?? []) as string[]).filter(tag => student.customTags?.[tag])
            : student.schulform === 'R' ? [student.bku && 'BKU', student.spanisch && 'Spanisch'] : [];
        return [
            student.alteKlasse, profil?.showGS && student.grundschule, ...merkmale, student.hasFSP && 'Förderschwerpunkt'
        ].filter(Boolean).join(' · ');
    });

    // Bemerkung aus den importierten Rohdaten (bleibt im Export erhalten).
    let bemerkung = $derived.by(() => {
        const rd = student.rawData || {};
        const key = Object.keys(rd).find(k => k.toLowerCase().includes('bemerk'));
        return key ? (rd[key] || '').trim() : '';
    });

    /** Sitzt das Kind, von dem dieses getrennt sein soll, in derselben Klasse? */
    function verletzt(name: string): boolean {
        const klasse = student.zugewiesenZu ? domainState.klassenByName.get(student.zugewiesenZu) : undefined;
        return !!klasse?.mitglieder.some(m => m.fullname.toLowerCase() === name.toLowerCase());
    }

    const UNBEKANNT = 'Diesen Namen gibt es in der Schülerliste nicht. Vermutlich ein Tippfehler.';

    /** Zeichen und Worte zu einem Wunsch. */
    function erklaere(name: string, stand: Wunschstand | null): { icon: string; farbe?: string; kurz?: string; grund: string } {
        switch (stand) {
            case 'erfuellt': return { icon: 'check', farbe: 'text-md-erfolg', grund: 'Wunsch erfüllt' };
            case 'offen': return { icon: 'close', grund: 'Wunsch nicht erfüllt' };
            case 'unbekannt': return { icon: 'help', farbe: 'text-md-warnung', kurz: 'nicht in der Liste', grund: UNBEKANNT };
            case 'unmoeglich': return { icon: 'remove', ...hinderungsgrund(name) };
            default: return { icon: 'remove', kurz: 'eigener Name', grund: 'Ein Wunsch auf sich selbst zählt nicht. Vermutlich ist jemand anderes gemeint.' };
        }
    }
</script>

{#snippet geschlecht()}
    {#if student.geschlecht === 'M' || student.geschlecht === 'W'}
        {const junge = $derived(student.geschlecht === 'M')}
        <span role="img" class="material-symbols-rounded text-[16px] {junge ? 'text-balken-jungen' : 'text-balken-maedchen'}" title={junge ? 'männlich' : 'weiblich'}>{junge ? 'male' : 'female'}</span>
    {/if}
{/snippet}

{#snippet wunsch(nummer: number, name: string | undefined, stand: Wunschstand | null)}
    {#if name}
        {const w = $derived(erklaere(name, stand))}
        <div class="flex items-start gap-1.5" title={w.grund}>
            <span role="img" aria-label={w.grund} class="material-symbols-rounded text-[16px] {w.farbe ?? ''}">{w.icon}</span>
            <span class="min-w-0 wrap-anywhere">
                W{nummer}
                <span class={stand === 'erfuellt' ? 'text-md-on-surface font-medium' : ''}>{name}{domainState.getStudentSuffix(name, student.schulform)}</span>{#if w.kurz}<span class={stand === 'unbekannt' ? 'text-md-warnung' : ''}>, {w.kurz}</span>{/if}
            </span>
        </div>
    {/if}
{/snippet}

{#snippet trennung(name: string | undefined)}
    {#if name}
        {const zusammen = $derived(verletzt(name))}
        {const unbekannt = $derived(domainState.isUnknownName(name))}
        <div class="flex items-start gap-1.5 {zusammen ? 'text-md-error font-medium' : ''}" title={unbekannt ? UNBEKANNT : undefined}>
            <span aria-hidden="true" class="material-symbols-rounded text-[16px] {unbekannt ? 'text-md-warnung' : ''}">{unbekannt ? 'help' : 'block'}</span>
            <span class="min-w-0 wrap-anywhere">
                {zusammen ? 'soll getrennt sein von' : 'getrennt von'}
                {name}{domainState.getStudentSuffix(name, student.schulform)}{#if unbekannt}<span class="text-md-warnung">, nicht in der Liste</span>{/if}
            </span>
        </div>
    {/if}
{/snippet}

{#snippet auffaellig(icon: string, text: string, farbe: string)}
    <div class="flex items-center gap-1.5 mt-1.5 font-medium {farbe}"><span aria-hidden="true" class="material-symbols-rounded text-[16px]">{icon}</span>{text}</div>
{/snippet}

{#snippet symbol(icon: string, titel: string, tu: () => void, an?: boolean)}
    <button type="button" class="symbolknopf klein" title={titel} aria-label={titel} aria-pressed={an} onclick={tu}>
        <span aria-hidden="true" class="material-symbols-rounded text-[18px]!">{icon}</span>
    </button>
{/snippet}

<div
    id={detail ? undefined : `student-card-${student.id}`}
    class="group/karte relative text-body-small text-md-on-surface-variant {detail
        ? 'rounded-md-small p-2 -m-2' : 'rounded-md-medium border border-md-outline-variant p-3'} {suchtAnderes ? 'opacity-25' : ''} {hervorgehoben}"
    role="article"
    draggable={domainState.kannEinteilen && !suchtAnderes}
    ondragstart={(e) => beginneZiehen(e, student)}
    onmouseenter={() => { if (!uiState.searchQuery) uiState.hoveredStudent = student; }}
    onmouseleave={() => uiState.hoveredStudent = null}
>
    <div class="flex items-center gap-1.5">
        {@render geschlecht()}
        <strong class="min-w-0 wrap-anywhere {detail ? 'text-title-medium' : 'text-title-small'} text-md-on-surface">{student.nachname}, {student.vorname}</strong>
        {#if student.isLocked}<span role="img" class="material-symbols-rounded text-[16px]" title="Fixiert, bleibt beim Neuwürfeln stehen">lock</span>{/if}
    </div>
    {#if angaben}<div class="mt-0.5 pl-5.5 wrap-anywhere">{angaben}</div>{/if}
    {#if bemerkung && (detail || showBemerkung)}<p class="mt-1.5 px-2 py-1.5 rounded-md-small bg-md-surface-container text-md-on-surface wrap-anywhere">{bemerkung}</p>{/if}

    <div class="mt-1.5 flex flex-col gap-0.5">
        {@render wunsch(1, student.w1, w1Stand)}
        {@render wunsch(2, student.w2, w2Stand)}
        {@render wunsch(3, student.w3, w3Stand)}
        {@render trennung(student.dn1)}
        {@render trennung(student.dn2)}
    </div>
    <!-- Beim Überfliegen einer langen Spalte sieht man die kleinen Kreuze nicht, wohl aber diese Zeile. -->
    {#if hasConflict}{@render auffaellig('error', 'Trennungs-Konflikt', 'text-md-error')}{/if}
    {#if ohneWunsch}{@render auffaellig('warning', 'Kein Wunsch erfüllt', 'text-md-warnung')}{/if}
    {#if student.schulform === 'schwebend'}{@render auffaellig('warning', 'Schulzweig steht nicht fest', 'text-md-warnung')}{/if}

    {#if detail && !domainState.abgeschlossen}
        <div class="flex flex-wrap gap-2 mt-3">
            <button type="button" class="knopf klein ton" onclick={() => uiState.openEditor(student)}>
                <span aria-hidden="true" class="material-symbols-rounded">edit</span>Bearbeiten
            </button>
            {#if domainState.darfEinteilen}
                <button type="button" class="knopf klein ton" title={schlossHinweis} onclick={() => domainState.toggleLock(student.id)}>
                    <span aria-hidden="true" class="material-symbols-rounded">{student.isLocked ? 'lock_open' : 'lock'}</span>{student.isLocked ? 'Lösen' : 'Fixieren'}
                </button>
            {/if}
        </div>
    {:else if !detail && (bemerkung || !domainState.abgeschlossen)}
        <!-- Über der Karte statt darunter: Eine unsichtbare Leiste belegte je Karte 49 Pixel, bei einer
             vollen Klasse fast 1500 Pixel Scrollweg für nichts. Mit dem Finger ist sie immer zu sehen. -->
        <div
            class="flex justify-end pointer-coarse:gap-4 rounded-md-full opacity-0 group-hover/karte:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 absolute right-1 top-1.5 bg-md-surface pointer-coarse:static pointer-coarse:mt-2"
            role="presentation"
            ondragstart={e => e.stopPropagation()}
        >
            {#if bemerkung}{@render symbol('sticky_note_2', showBemerkung ? 'Bemerkung ausblenden' : 'Bemerkung anzeigen', () => showBemerkung = !showBemerkung, showBemerkung)}{/if}
            {#if !domainState.abgeschlossen}
                {#if domainState.darfEinteilen}{@render symbol(student.isLocked ? 'lock' : 'lock_open', schlossHinweis, () => domainState.toggleLock(student.id), student.isLocked)}{/if}
                {@render symbol('accessibility', student.hasFSP ? 'Förderschwerpunkt entfernen' : 'Förderschwerpunkt eintragen', () => domainState.toggleFSP(student.id), student.hasFSP)}
                {@render symbol('edit', 'Bearbeiten', () => uiState.openEditor(student))}
                {@render symbol('delete', 'Löschen', () => uiState.zuLoeschen = student)}
            {/if}
        </div>
    {/if}
    {#if domainState.anschluss}<domainState.anschluss.Marke kind={student.id} />{/if}
</div>
