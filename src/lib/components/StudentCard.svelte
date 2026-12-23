<script lang="ts">
    import type { Student } from '../types';
    import { sindGetrennt, type Wunschstand } from '../algorithm/wunschstand';
    import { uiState, domainState } from '../state/index';
    import { beginneZiehen } from '../state/ziehen';
    import { musikprofil } from '../algorithm/klassen';
    import ConfirmModal from './ConfirmModal.svelte';

    /**
     * `kompakt` schaltet auf eine Zeile je Kind um. Bewusst dieselbe Komponente mit
     * einer Eigenschaft statt einer zweiten Karte: Zwei Fassungen desselben Inhalts
     * sind in diesem Projekt schon dreimal auseinandergelaufen.
     *
     * `detail` ist die Karte des gewählten Kindes neben der Übersicht: Sie steht für sich,
     * die Knöpfe sind also ohne Überfahren zu sehen, und die ID bleibt der Zeile im Board.
     */
    let { student, kompakt = false, detail = false }: { student: Student; kompakt?: boolean; detail?: boolean } = $props();

    // iPad: Bemerkungen und Löschbestätigung dürfen nicht am Hover bzw. am
    // nativen confirm() hängen - beides funktioniert auf Touch-Geräten nicht gut.
    let showBemerkung = $state(false);
    let confirmDelete = $state(false);

    let isSearchActive = $derived(uiState.searchQuery.length > 0);
    let isMatch = $derived(
        student.fullname.toLowerCase().includes(uiState.searchQuery.toLowerCase())
    );

    let hasConflict = $derived(domainState.hasConflict(student));
    let [w1Stand, w2Stand, w3Stand] = $derived(domainState.wunschstand(student));

    // Gewarnt wird nur, wenn wenigstens ein Wunsch hätte aufgehen können. Waren alle von
    // vornherein unmöglich, erklären das die Marken an den Wunschzeilen, und der Balken
    // würde der Verteilung ein Versagen vorwerfen, das keines ist.
    let ohneWunsch = $derived(domainState.istOhneWunsch(student));

    // Bestimme Border- und Hintergrund-Klasse mit klarer Priorität
    let borderBgClass = $derived.by(() => {
        if (hasConflict) return 'border-md-error/30 bg-md-error-container/10';
        if (student.isLocked) return 'border-amber-400 bg-amber-50/20';
        return 'border-md-outline-variant/20';
    });

    const HERVORHEBUNG = {
        selbst: 'ring-2 ring-md-primary scale-[1.02] shadow-sm z-10 bg-md-primary-container/10',
        wunsch: 'ring-2 ring-green-500 scale-[1.02] shadow-sm !bg-green-50/60 !border-green-300 z-10',
        trennung: 'ring-2 ring-md-error scale-[1.02] shadow-sm !bg-md-error-container/20 !border-md-error/30 z-10'
    };
    let hoverHighlightClass = $derived.by(() => {
        const beziehung = detail ? null : domainState.beziehung(student);
        return beziehung ? HERVORHEBUNG[beziehung] : '';
    });

    /**
     * Warum ein Wunsch nicht aufgehen kann: kurz für die Marke, ausführlich für den Titel.
     *
     * Ohne diese Marke stünde auf der Karte nur ein Kreuz, und niemand wüsste, warum. Beim
     * Musikprofil ist es besonders wenig offensichtlich: Beide Kinder sind am Gymnasium,
     * aber die Bläserklasse ist ein ganzer Klassenverband, da kann der Freund ohne
     * Instrument nicht mit hinein.
     */
    function hinderungsgrund(name: string): { marke: string; grund: string } {
        const imZweig = domainState.studentByFormAndLowerName.get(student.schulform + '|' + name.toLowerCase());
        if (imZweig && sindGetrennt(student, imZweig)) {
            return { marke: 'Trennung', grund: `Unmöglich: Von ${name} soll dieses Kind zugleich getrennt sein.` };
        }
        if (imZweig) {
            const ziel = (s: Student) => musikprofil(s, domainState.selectedProfile?.id) ?? 'eine gemischte Klasse';
            return { marke: '≠ Profil', grund: `Unmöglich: ${name} gehört in ${ziel(imZweig)}, dieses Kind in ${ziel(student)}.` };
        }
        const partner = domainState.studentByLowerName.get(name.toLowerCase());
        if (student.schulform === 'schwebend' || partner?.schulform === 'schwebend') {
            return { marke: 'Zweig offen', grund: 'Noch nicht zu entscheiden: Der Zweig eines der beiden Kinder steht nicht fest.' };
        }
        const istJ5 = domainState.selectedProfile?.id === 'j5';
        const [kurz, lang] = partner?.schulform === 'R'
            ? (istJ5 ? ['Gym', 'Gymnasium'] : ['R', 'Realschule'])
            : (istJ5 ? ['Fö', 'Förderklasse'] : ['H', 'Hauptschule']);
        return { marke: `≠ Zweig (${kurz})`, grund: `Unmöglich: Wunschpartner ist im Zweig ${lang}.` };
    }

    let isHighlighted = $derived(!detail && uiState.searchHighlightedStudentId === student.id);


    // Gibt es überhaupt Merkmale? Sonst entfällt die ganze Zeile samt Abstand.
    let hatMerkmale = $derived.by(() => {
        if (student.hasFSP || student.schulform === 'schwebend') return true;
        if (domainState.selectedProfile?.id === 'j5') {
            return (domainState.selectedProfile.tags ?? []).some((t: string) => student.customTags?.[t]);
        }
        return (student.bku || student.spanisch) && student.schulform === 'R';
    });

    // Bemerkung aus den importierten Rohdaten (bleibt im Export erhalten).
    let bemerkung = $derived.by(() => {
        const rd = student.rawData || {};
        const key = Object.keys(rd).find(k => k.toLowerCase().includes('bemerk'));
        return key ? (rd[key] || '').trim() : '';
    });

    /**
     * In der kompakten Zeile ist für Wünsche und Trennungen kein Platz. Damit sie
     * trotzdem erreichbar bleiben, stehen sie im Titel-Text – ohne Umschalten in
     * die ausführliche Ansicht.
     */
    let kompaktTitel = $derived.by(() => {
        const zeilen: string[] = [`${student.nachname}, ${student.vorname}`];
        if (student.alteKlasse) zeilen[0] += `  (${student.alteKlasse})`;
        const zeichen = (stand: Wunschstand | null) =>
            stand ? { erfuellt: '✓', offen: '✗', unmoeglich: '–', unbekannt: '?' }[stand] : '';
        if (student.w1) zeilen.push(`W1: ${student.w1} ${zeichen(w1Stand)}`);
        if (student.w2) zeilen.push(`W2: ${student.w2} ${zeichen(w2Stand)}`);
        if (student.w3) zeilen.push(`W3: ${student.w3} ${zeichen(w3Stand)}`);
        if (student.dn1) zeilen.push(`Trennung: ${student.dn1}`);
        if (student.dn2) zeilen.push(`Trennung: ${student.dn2}`);
        if (bemerkung) zeilen.push(bemerkung);
        return zeilen.join('\n');
    });

    // Farbdisziplin: Merkmal-Tags sind Identität, keine Signale. Alle in einem
    // neutralen tonalen Stil - Rot bleibt exklusiv für Konflikte, Amber für
    // Datenprobleme. Vorher trug jede Karte bis zu sieben Farbfamilien.
    const TAG_CHIP = 'bg-md-surface-high/60 text-md-on-surface-variant border-md-outline-variant/40';

    // Returns true only when the named student is in the SAME class as this student (real conflict).
    // Fulfilled separations (different class) should render neutral, not red.
    function isSepConflict(targetName: string): boolean {
        if (!student.zugewiesenZu || !targetName) return false;
        const k = domainState.klassenByName.get(student.zugewiesenZu);
        if (!k) return false;
        return k.mitglieder.some(m => m.fullname.toLowerCase() === targetName.toLowerCase());
    }
</script>

<!-- Wunsch- und Trennungszeilen standen bis vor Kurzem fünfmal fast wortgleich
     im Markup. Das war nicht nur lang, es hat auch einen Fehler vervielfacht:
     der Icon-Name `help_outline` stammt aus den alten Material Icons und existiert
     in Material Symbols nicht mehr — er stand dreimal da und zeigte dreimal
     seinen eigenen Namen als Text statt eines Fragezeichens. -->
{#snippet wunschZeile(nummer: number, name: string | undefined, stand: Wunschstand | null)}
    {#if name}
        <div class="flex flex-wrap items-center gap-1">
            <span class="text-green-700 font-semibold shrink-0">W{nummer}:</span>
            {#if stand === 'unbekannt'}
                <span class="underline decoration-wavy decoration-amber-600 text-md-on-surface-variant cursor-help" title="Dieser Name existiert nicht in der Excel-Liste (Tippfehler?)">{name}</span>
                <span class="material-symbols-rounded text-[12px] text-amber-600 shrink-0 select-none" title="Tippfehler / Name existiert nicht">help</span>
            {:else if stand === 'erfuellt'}
                <span class="text-md-on-surface font-semibold">{name}{domainState.getStudentSuffix(name, student.schulform)}</span>
                <span class="material-symbols-rounded text-[12px] text-green-700 font-bold shrink-0 select-none" title="Erfüllt">check</span>
            {:else}
                <span class="text-md-outline shrink-0">{name}{domainState.getStudentSuffix(name, student.schulform)}</span>
                {#if stand === 'offen'}
                    <span class="material-symbols-rounded text-[12px] text-md-on-surface-variant font-bold shrink-0 select-none" title="Nicht erfüllt">close</span>
                {:else}
                    <!-- Bewusst grau statt amber: Dass der Wunsch nicht aufgehen kann, ist ein
                         Fakt der Daten, keine Aufgabe. Auf einem vollen Board standen über 50
                         dieser Marken in Warnfarbe und übertönten die echten Hinweise. -->
                    {@const { marke, grund } = stand ? hinderungsgrund(name) : { marke: 'eigener Name', grund: 'Ein Wunsch auf sich selbst zählt nicht. Vermutlich ist jemand anderes gemeint.' }}
                    <span class="bg-md-surface-low text-md-on-surface-variant border border-md-outline-variant/60 font-medium text-xs px-2 py-0.5 rounded-md cursor-help shrink-0" title={grund}>{marke}</span>
                {/if}
            {/if}
        </div>
    {/if}
{/snippet}

{#snippet trennungsZeile(nummer: number, name: string | undefined)}
    {#if name}
        {@const konflikt = isSepConflict(name)}
        <div class="flex flex-wrap items-center gap-1">
            <span class="{konflikt ? 'text-md-error' : 'text-md-on-surface-variant'} font-semibold shrink-0 inline-flex items-center">
                <span class="material-symbols-rounded text-[12px] {konflikt ? 'text-md-error' : 'text-md-on-surface-variant'} mr-0.5">{konflikt ? 'block' : 'do_not_disturb_on'}</span> Trennung {nummer}:
            </span>
            {#if domainState.isUnknownName(name)}
                <span class="underline decoration-wavy decoration-amber-600 text-md-on-surface-variant cursor-help" title="Dieser Name existiert nicht in der Excel-Liste (Tippfehler?)">{name}</span>
            {:else}
                <span class="{konflikt ? '' : 'text-md-on-surface-variant'}">{name}{domainState.getStudentSuffix(name, student.schulform)}</span>
            {/if}
        </div>
    {/if}
{/snippet}

<div
    id={detail ? undefined : `student-card-${student.id}`}
    class="group/karte bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-small text-[12px] transition-all duration-200 relative cursor-grab active:cursor-grabbing hover:shadow-md hover:border-md-outline-variant/50 {kompakt ? 'px-2 py-1.5 pointer-coarse:py-3.5' : detail ? 'p-3 flex flex-col' : 'p-3 pb-11 pointer-coarse:pb-14 hover:-translate-y-0.5'} {borderBgClass} {isSearchActive && !isMatch ? 'opacity-20 scale-[0.97]' : ''} {hoverHighlightClass} {isHighlighted ? 'ring-2 ring-md-primary ring-offset-2 scale-[1.03] shadow-lg z-20 bg-md-primary-container/20! border-md-primary! font-medium' : ''} print:break-inside-avoid print:bg-white print:border-black print:shadow-none"
    role="article"
    draggable={domainState.darfEinteilen && (!isSearchActive || isMatch)}
    ondragstart={(e) => beginneZiehen(e, student)}
    onmouseenter={() => { if (!isSearchActive) uiState.hoveredStudent = student }}
    onmouseleave={() => { uiState.hoveredStudent = null }}
>
{#if kompakt}
    <!-- Kompakte Fassung: eine Zeile. Alles, was zum Überblicken nötig ist – Name,
         Geschlecht und die Zustände, nach denen man beim Nachbessern sucht. Die
         Einzelheiten (Wunschnamen, Grundschule, Bemerkung) stehen im Titel-Text
         und in der ausführlichen Ansicht. -->
    <!-- Rechts ist Platz für die Knopfleiste reserviert. Vorher lag sie über den
         Marken und blendete sie beim Überfahren aus – man fährt eine Zeile aber
         gerade an, um genauer hinzusehen. -->
    <div class="flex items-center gap-1.5 min-w-0 leading-tight pr-14 pointer-coarse:pr-24">
        {#if student.geschlecht === 'M' || student.geschlecht === 'W'}
            <span
                class="material-symbols-rounded text-[14px] shrink-0 select-none {student.geschlecht === 'M' ? 'text-md-primary' : 'text-pink-700'}"
                title={student.geschlecht === 'M' ? 'männlich' : 'weiblich'}
            >{student.geschlecht === 'M' ? 'male' : 'female'}</span>
        {/if}
        <span class="truncate font-semibold text-md-on-surface" title={kompaktTitel}>
            {student.nachname}, {student.vorname}
        </span>

        <span class="ml-auto flex items-center gap-1 shrink-0">
            {#if student.grundschule && domainState.selectedProfile?.showGS}
                <span class="text-[9px] text-md-primary/70 font-medium max-w-20 truncate hidden xl:inline" title="Abgebende Grundschule">{student.grundschule}</span>
            {/if}
            {#if student.hasFSP}
                <span class="material-symbols-rounded text-[13px] text-md-on-secondary-container" title="Förderschwerpunkt">accessibility</span>
            {/if}
            {#if student.isLocked}
                <!-- Bewusst neutral statt amber: Amber heisst in diesem Programm
                     "hier stimmt etwas nicht". Fixiert ist aber ein gewollter Zustand,
                     und der amberfarbene Rahmen der Zeile zeigt ihn ohnehin schon an. -->
                <span class="material-symbols-rounded text-[13px] text-md-on-surface-variant" title="Fixiert – bleibt beim Neuwürfeln stehen">lock</span>
            {/if}
            {#if ohneWunsch}
                <span class="material-symbols-rounded text-[13px] text-amber-600" title="Kein Wunsch erfüllt">warning</span>
            {/if}
            {#if hasConflict}
                <span class="material-symbols-rounded text-[13px] text-md-error" title="Trennungs-Konflikt">block</span>
            {/if}
        </span>
    </div>
{:else}
    <div class="flex justify-between items-start mb-2">
        <div class="flex items-center gap-1.5 pr-2">
            {#if student.isLocked}
                <span class="material-symbols-rounded text-[14px] text-amber-600 shrink-0" title="Fixiert">lock</span>
            {/if}
            <!-- Geschlecht als kompaktes Symbol direkt am Namen: vorher belegte es eine
                 eigene Zeile und kodierte dasselbe doppelt (Symbol UND Buchstabe). -->
            {#if student.geschlecht === 'M' || student.geschlecht === 'W'}
                <span
                    class="material-symbols-rounded text-[15px] shrink-0 select-none {student.geschlecht === 'M' ? 'text-md-primary' : 'text-pink-700'}"
                    title={student.geschlecht === 'M' ? 'männlich' : 'weiblich'}
                >{student.geschlecht === 'M' ? 'male' : 'female'}</span>
            {/if}
            <strong class="text-md-on-surface break-all font-semibold leading-tight">{student.nachname}, {student.vorname}</strong>
            {#if bemerkung}
                <button
                    class="material-symbols-rounded text-[16px] text-md-primary shrink-0 select-none cursor-pointer p-1.5 -m-1 rounded-md-full hover:bg-md-primary/10 transition-colors"
                    title={bemerkung}
                    aria-label="Bemerkung anzeigen"
                    aria-expanded={showBemerkung}
                    onclick={() => showBemerkung = !showBemerkung}
                >sticky_note_2</button>
            {/if}
        </div>
        <div class="flex flex-col items-end gap-1 shrink-0">
            <span class="text-[10px] text-md-on-surface-variant/70 font-mono" title="Bisherige Klasse">{student.alteKlasse}</span>
            {#if domainState.selectedProfile?.showGS && student.grundschule}
                <span class="text-[9px] text-md-primary font-medium bg-md-primary-container/10 px-1.5 py-0.5 rounded-md border border-md-primary/10" title="Abgebende Grundschule">{student.grundschule}</span>
            {/if}
        </div>
    </div>

    {#if showBemerkung && bemerkung}
        <div class="mb-2 px-2.5 py-1.5 bg-md-primary-container/20 border border-md-primary/10 rounded-md-small text-[11px] text-md-on-surface leading-snug flex gap-1.5 items-start">
            <span class="material-symbols-rounded text-[14px] text-md-primary shrink-0">sticky_note_2</span>
            <span>{bemerkung}</span>
        </div>
    {/if}

    <!-- Merkmalszeile nur rendern, wenn es auch Merkmale gibt - sonst blieb eine
         leere Zeile mit Abstand stehen (das Geschlecht steht jetzt in der Kopfzeile). -->
    {#if hatMerkmale}
    <div class="flex flex-wrap gap-1 mb-2">
        {#if domainState.selectedProfile?.id === 'j5'}
            {#each domainState.selectedProfile.tags as tag}
                {#if student.customTags?.[tag]}
                    <span class="px-2 py-0.5 text-[10px] font-bold rounded-md-full border {TAG_CHIP}">{tag}</span>
                {/if}
            {/each}
        {:else}
            {#if student.bku && student.schulform === 'R'}
                <span class="px-2.5 py-1 text-[11px] font-medium rounded-full border {TAG_CHIP}">BKU</span>
            {/if}
            {#if student.spanisch && student.schulform === 'R'}
                <span class="px-2.5 py-1 text-[11px] font-medium rounded-full border {TAG_CHIP}">Spanisch</span>
            {/if}
        {/if}

        {#if student.hasFSP}
            <span class="px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container border border-md-secondary-container flex items-center gap-1">
                <span class="material-symbols-rounded text-[14px]">accessibility</span>
                FSP
            </span>
        {/if}

        {#if student.schulform === 'schwebend'}
            <span class="bg-orange-100 text-orange-800 font-semibold text-xs px-2 py-1 rounded-md">⚠️ Zweig schwebend</span>
        {/if}
    </div>
    {/if}

    <div class="text-[11px] text-md-on-surface-variant mb-2 leading-relaxed space-y-0.5">
        {@render wunschZeile(1, student.w1, w1Stand)}
        {@render wunschZeile(2, student.w2, w2Stand)}
        {@render wunschZeile(3, student.w3, w3Stand)}
        {@render trennungsZeile(1, student.dn1)}
        {@render trennungsZeile(2, student.dn2)}
    </div>
{/if}

    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- Absolut positioniert: mit opacity-0 blieb die Leiste unsichtbar, belegte aber
         weiterhin rund 49px Layout-Höhe je Karte - bei einer 30er-Klasse fast 1500px
         Scrollweg für nichts. Als Overlay über dem Kartenfuss entfällt der reservierte
         Platz, ohne dass die Karte beim Überfahren springt. -->
    <div 
        class="flex justify-end gap-1 items-center print:hidden {detail
            ? 'order-last mt-2'
            : `absolute rounded-md-full bg-md-surface-lowest/95 backdrop-blur-[2px] shadow-sm border border-md-outline-variant/25 px-1 py-0.5 opacity-0 group-hover/karte:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 transition-opacity duration-200 ${kompakt ? 'right-1 top-1/2 -translate-y-1/2' : 'right-2 bottom-1.5'}`}"
        ondragstart={e => e.stopPropagation()}
    >
        {#if domainState.darfEinteilen}
        <button 
            onclick={() => domainState.toggleLock(student.id)} 
            class="{kompakt ? 'h-7 w-7 pointer-coarse:h-12 pointer-coarse:w-12' : 'h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10'} flex items-center justify-center text-xs font-semibold rounded-full transition-colors cursor-pointer {student.isLocked ? 'bg-amber-50 text-amber-600 shadow-inner ring-1 ring-amber-100' : 'bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600'}"
            title="Schüler fixieren"
        >
            <span class="material-symbols-rounded {kompakt ? 'text-[14px] pointer-coarse:text-[18px]' : 'text-[16px]'}">{student.isLocked ? 'lock' : 'lock_open'}</span>
        </button>
        {/if}
        {#if !kompakt}
        <button 
            onclick={() => domainState.toggleFSP(student.id)} 
            class="{kompakt ? 'h-7 w-7 pointer-coarse:h-12 pointer-coarse:w-12' : 'h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10'} flex items-center justify-center text-xs font-semibold rounded-full transition-colors cursor-pointer {student.hasFSP ? 'bg-emerald-50 text-emerald-600 shadow-inner ring-1 ring-emerald-100' : 'bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600'}"
            title="FSP Status umschalten"
        >
            <span class="material-symbols-rounded text-[16px]">accessibility</span>
        </button>
        {/if}
        <button 
            onclick={() => uiState.openEditor(student)} 
            class="{kompakt ? 'h-7 w-7 pointer-coarse:h-12 pointer-coarse:w-12' : 'h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10'} flex items-center justify-center text-xs font-semibold rounded-full transition-colors cursor-pointer bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
            title="Schüler bearbeiten"
        >
            <span class="material-symbols-rounded {kompakt ? 'text-[14px] pointer-coarse:text-[18px]' : 'text-[16px]'}">edit</span>
        </button>
        {#if !kompakt}
        <button 
            onclick={() => confirmDelete = true} 
            class="{kompakt ? 'h-7 w-7 pointer-coarse:h-12 pointer-coarse:w-12' : 'h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10 ml-1'} flex items-center justify-center text-xs font-semibold rounded-full transition-colors cursor-pointer bg-slate-100 text-slate-400 hover:bg-red-100 hover:text-red-600"
            title="Schüler löschen"
        >
            <span class="material-symbols-rounded text-[16px]">delete</span>
        </button>
        {/if}
    </div>

    {#if !kompakt && (hasConflict || ohneWunsch)}
        <div class="mt-2 text-xs flex flex-col gap-1.5">
            {#if hasConflict}
                <div class="text-md-on-error-container bg-md-error-container border border-md-error/20 rounded-md-small px-2 py-1 flex items-center gap-1 shadow-sm font-semibold">
                    <span class="material-symbols-rounded text-[14px] text-md-error">block</span>
                    <span>Trennungs-Konflikt!</span>
                </div>
            {/if}
            
            <!-- Kompakt gehalten: die beiden Namen standen hier ein zweites Mal, obwohl
                 sie mit ihrem ✗ schon zwei Zeilen weiter oben stehen. Der Hinweis selbst
                 bleibt - beim Überfliegen einer 30er-Spalte sieht man die kleinen ✗ nicht,
                 wohl aber diese Zeile. Die Form entspricht jetzt dem Trennungs-Konflikt
                 darüber, das spart je Karte rund 50 Pixel Scrollweg. -->
            {#if ohneWunsch}
                <div class="text-amber-900 bg-amber-50 border border-amber-200 rounded-md-small px-2 py-1 flex items-center gap-1 shadow-sm font-semibold">
                    <span class="material-symbols-rounded text-[14px] text-amber-600">warning</span>
                    <span>Kein Wunsch erfüllt</span>
                </div>
            {/if}
        </div>
    {/if}
    {#if domainState.anschluss}<domainState.anschluss.Marke kind={student.id} />{/if}
</div>

<ConfirmModal
    show={confirmDelete}
    title="Schüler löschen?"
    message={`${student.fullname} wird aus der Liste entfernt. (Mit Rückgängig wiederherstellbar)`}
    confirmText="Löschen"
    onConfirm={() => { confirmDelete = false; domainState.deleteStudent(student.id); }}
    onCancel={() => confirmDelete = false}
/>
