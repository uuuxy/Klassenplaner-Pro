<script lang="ts">
    import type { Student } from '../types';
    import { uiState, domainState } from '../state/index';
    import { beginneZiehen } from '../state/ziehen';
    import Wunschmarke, { WUNSCHTEXT } from './Wunschmarke.svelte';

    /** Ein Kind in der Übersicht: Name, Zustände und der Stand seiner Wünsche in einer Zeile. */
    let { student }: { student: Student } = $props();

    let staende = $derived(domainState.wunschstand(student));
    let ohneWunsch = $derived(domainState.istOhneWunsch(student));
    let konflikt = $derived(domainState.hasConflict(student));
    let beziehung = $derived(domainState.beziehung(student));
    let gewaehlt = $derived(uiState.gewaehltId === student.id);
    let passtZurSuche = $derived(student.fullname.toLowerCase().includes(uiState.searchQuery.toLowerCase()));

    const TON = {
        selbst: 'bg-md-primary-container text-md-on-primary-container',
        wunsch: 'bg-green-100 text-green-900 ring-1 ring-inset ring-green-600',
        trennung: 'bg-md-error-container text-md-on-error-container ring-1 ring-inset ring-md-error'
    };

    let merkmale = $derived([
        ...[student.w1, student.w2, student.w3].map((wunsch, i) => {
            const stand = staende[i];
            return stand ? `W${i + 1}: ${wunsch} – ${WUNSCHTEXT[stand]}` : '';
        }),
        ...[student.dn1, student.dn2].map(name => (name ? `Trennung von ${name}` : '')),
        ohneWunsch ? 'Kein Wunsch erfüllt' : '',
        konflikt ? 'Trennungs-Konflikt' : '',
        student.hasFSP ? 'Förderschwerpunkt' : '',
        student.isLocked ? 'Fixiert' : ''
    ].filter(Boolean));

    function waehle() {
        uiState.gewaehltId = gewaehlt ? null : student.id;
    }
</script>

<!-- Kein <button>: Firefox lässt Knöpfe nicht ziehen. -->
<div
    id="student-card-{student.id}"
    role="button"
    tabindex="0"
    draggable={domainState.darfEinteilen}
    aria-pressed={gewaehlt}
    aria-label="{student.nachname}, {student.vorname}. {merkmale.join('. ')}"
    title={merkmale.join('\n')}
    class="zeile relative px-1 flex items-center gap-1 leading-none rounded-sm border-l-3 cursor-pointer select-none text-md-on-surface hover:bg-md-surface-high outline-offset-[-2px] {ohneWunsch ? 'border-amber-600' : 'border-transparent'} {beziehung ? TON[beziehung] : ''} {passtZurSuche ? '' : 'opacity-25'} {uiState.searchHighlightedStudentId === student.id ? 'ring-2 ring-inset ring-md-primary' : ''}"
    onclick={waehle}
    onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehle(); } }}
    ondragstart={(e) => beginneZiehen(e, student)}
    onmouseenter={() => uiState.hoveredStudent = student}
    onmouseleave={() => uiState.hoveredStudent = null}
    onfocus={() => uiState.hoveredStudent = student}
    onblur={() => uiState.hoveredStudent = null}
>
    <!-- leading-normal: truncate schneidet am Rand der Zeile ab, sonst fehlten die Unterlängen. -->
    <span class="truncate flex-1 leading-normal {gewaehlt ? 'font-semibold' : ''}">{student.nachname}, {student.vorname}</span>
    {#if konflikt}<span class="material-symbols-rounded text-[13px] text-md-error shrink-0">block</span>{/if}
    {#if student.hasFSP}<span class="material-symbols-rounded text-[13px] opacity-70 shrink-0">accessibility</span>{/if}
    {#if student.isLocked}<span class="material-symbols-rounded text-[12px] opacity-70 shrink-0">lock</span>{/if}
    <!-- Platz für zwei Zeichen, damit Schloss und Förderzeichen untereinander stehen. -->
    <span class="flex items-center justify-end gap-0.75 shrink-0 min-w-4.25">
        {#each staende as stand}{#if stand}<Wunschmarke {stand} />{/if}{/each}
    </span>
    {#if domainState.anschluss}<domainState.anschluss.Marke kind={student.id} />{/if}
</div>

<style>
    /* Die Höhe gibt Klassenuebersicht.svelte vor: so viel, dass die grösste Klasse auf den
       Bildschirm passt. Mit dem Finger braucht es mehr, dort wird lieber gescrollt. */
    .zeile {
        height: var(--zeilenhoehe, 20px);
        font-size: clamp(12px, calc(var(--zeilenhoehe, 20px) * 0.56), 14px);
    }
    @media (pointer: coarse) {
        .zeile { height: 38px; font-size: 14px; }
    }
</style>
