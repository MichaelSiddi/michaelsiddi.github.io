import {
  el,
  title,
  heading,
  panel,
  button,
  actions,
  field,
  input,
  number,
  form,
  formSection,
  grid,
  hint,
  select,
  tick,
  confirmDialog,
  details,
  dl,
} from './ui.js';
import { checkSettings } from '../data/repositories.js';
import { backup, readBackup, mergePlan, restore } from '../services/backup-service.js';
import { activeMedicationPDF } from '../services/pdf-service.js';
import { download, shareFile, canShareFile } from '../services/share-service.js';
export function settings(ctx) {
  const s = ctx.state.settings;
  const f = form(async (_, d) => {
    const data = {
      ...s,
      ...Object.fromEntries(d),
      leadBusinessDays: Number(d.get('leadBusinessDays')),
      groupingDays: Number(d.get('groupingDays')),
      includeRemainingDays: d.has('includeRemainingDays'),
    };
    checkSettings(data);
    await ctx.save(
      (state) => {
        state.settings = data;
      },
      { route: 'impostazioni' },
    );
  }, 'Salva impostazioni');
  const mode = select(
    'mode',
    [
      ['easy', 'Facile'],
      ['advanced', 'Avanzata'],
    ],
    s.mode,
  );
  const applyMode = el('button', { type: 'submit', class: 'primary', hidden: true }, 'Applica modalità');
  mode.onchange = () => {
    applyMode.hidden = mode.value === s.mode;
  };
  f.append(
    formSection(
      'Come vuoi usare l’app?',
      field('Modalità', mode),
      hint('Facile mostra i farmaci, le scorte e le ricette. Puoi cambiare modalità in qualsiasi momento.'),
      applyMode,
    ),
  );
  const preferences = [
    formSection(
      'Paziente',
      grid(
        field('Nome', input('patientFirstName', s.patientFirstName)),
        field('Cognome', input('patientLastName', s.patientLastName)),
      ),
    ),
    formSection(
      'Medico',
      grid(
        field(
          'Titolo',
          select(
            'doctorGender',
            [
              ['F', 'Dott.ssa'],
              ['M', 'Dott.'],
            ],
            s.doctorGender,
          ),
        ),
        field('Cognome del medico', input('doctorLastName', s.doctorLastName)),
      ),
    ),
    formSection(
      'Calendario prescrizioni',
      grid(
        field('Anticipo (giorni lavorativi)', number('leadBusinessDays', s.leadBusinessDays, 1, 60)),
        field('Raggruppamento (giorni di calendario)', number('groupingDays', s.groupingDays, 0, 90)),
      ),
      tick('Includi l’autonomia residua nel messaggio', 'includeRemainingDays', s.includeRemainingDays),
    ),
    formSection(
      'Aspetto',
      field(
        'Tema',
        select(
          'theme',
          [
            ['system', 'Sistema'],
            ['light', 'Chiaro'],
            ['dark', 'Scuro'],
          ],
          s.theme,
        ),
      ),
    ),
  ];
  f.append(...(ctx.easy ? [details('Preferenze personali', preferences)] : preferences));
  f.finish();
  function getPDF() {
    return new File([activeMedicationPDF(ctx.state, ctx.date)], 'Farmaci_assunti_' + ctx.date + '.pdf', {
      type: 'application/pdf',
    });
  }
  async function exportJSON(share) {
    if (
      !(await confirmDialog(
        'Esporta backup',
        hint(
          'Il file JSON non è cifrato. Contiene i dati personali, i farmaci e lo storico. Conservalo in un luogo sicuro.',
        ),
        share ? 'Condividi' : 'Scarica',
      ))
    )
      return;
    const file = new File(
      [JSON.stringify(backup(ctx.state, new Date().toISOString()), null, 2)],
      'GestioneMedicinali_backup_' + ctx.date + '.json',
      { type: 'application/json' },
    );
    if (share) await shareFile(file);
    else download(file, file.name);
  }
  const fileInput = input('file', '', {
    type: 'file',
    accept: '.json,application/json',
    'aria-label': 'Seleziona file di backup',
  });
  const importMode = select(
    'mode',
    [
      ['merge', 'Unisci all’archivio'],
      ['replace', 'Sostituisci tutto'],
    ],
    'merge',
  );
  const importer = form(async () => {
    const file = fileInput.files[0];
    if (!file) throw Error('Seleziona un file JSON.');
    const incoming = readBackup(await file.text(), ctx.date),
      local = ctx.state,
      choices = {};
    const conflicts =
      importMode.value === 'merge' ? mergePlan(local, incoming).filter((g) => g.conflict) : [];
    const preview = el(
      'div',
      { class: 'stack' },
      hint(
        importMode.value === 'merge'
          ? 'Gli elementi identici vengono ignorati. Per i conflitti scegli quale gruppo di dati conservare.'
          : 'L’archivio presente su questo dispositivo verrà sostituito.',
      ),
      dl([
        ['Farmaci nel file', incoming.medications.length],
        ['Confezioni', incoming.packages.length],
        ['Richieste', incoming.prescriptionRequests.length],
        ['Conflitti', conflicts.length],
      ]),
    );
    for (const g of conflicts) {
      const choice = select(
        'conflict',
        [
          ['', 'Scegli…'],
          ['local', 'Conserva i dati locali'],
          ['incoming', 'Usa i dati del file'],
        ],
        '',
      );
      choice.onchange = () => {
        choices[g.key] = choice.value;
      };
      function describe(side) {
        const part = g[side];
        if (part.settings) {
          const v = part.settings;
          return (
            [
              v.patientFirstName,
              v.patientLastName,
              v.doctorGender === 'F' ? 'Dott.ssa' : 'Dott.',
              v.doctorLastName,
            ]
              .filter(Boolean)
              .join(' ') +
            ' · anticipo ' +
            v.leadBusinessDays +
            ' · finestra ' +
            v.groupingDays +
            ' · tema ' +
            v.theme +
            ' · modalità ' +
            (v.mode === 'easy' ? 'facile' : 'avanzata')
          );
        }
        const names = (part.medications || []).map((m) => m.name + ' ' + m.strength).join(', ');
        return [
          names,
          (part.packages || []).length + ' confezioni',
          (part.movements || []).length + ' movimenti',
          (part.prescriptionRequests || []).length + ' richieste',
        ]
          .filter(Boolean)
          .join(' · ');
      }
      preview.append(
        field((g.semantic ? 'Possibile duplicato · ' : '') + g.label, choice),
        details(
          'Confronta i dati',
          dl([
            ['Dispositivo', describe('local')],
            ['File', describe('incoming')],
          ]),
        ),
      );
    }
    if (!(await confirmDialog('Anteprima importazione', preview, 'Conferma importazione'))) return;
    await ctx.save(
      (state, now) => {
        Object.assign(state, restore(state, incoming, importMode.value, choices, ctx.date, now));
      },
      {
        expectedRevision: local.metadata.revision,
        after: () => {
          ctx.draft = null;
        },
        route: 'impostazioni',
      },
    );
  }, 'Importa backup');
  importer.append(grid(field('File JSON', fileInput), field('Modalità di importazione', importMode)));
  importer.finish();
  const storage = hint('Verifica dello spazio locale…');
  const retry = button('Richiedi memoria persistente', () =>
    ctx.run(async () => {
      await navigator.storage.persist();
      await status();
    }),
  );
  retry.hidden = true;
  const status = async () => {
    try {
      await ctx.storageReady;
      const persisted = await navigator.storage?.persisted?.();
      retry.hidden = persisted || !navigator.storage?.persist;
      storage.textContent = persisted
        ? 'Memoria persistente concessa.'
        : 'Il browser può liberare lo spazio locale. Puoi salvare un backup manuale.';
    } catch {
      storage.textContent = 'Stato della memoria persistente non disponibile.';
    }
  };
  status();
  const backupPanel = panel(
    heading('Backup e ripristino', 'Esporta o ripristina l’intero archivio da un file JSON.'),
    actions(
      button('Esporta backup', () => ctx.run(() => exportJSON(false))),
      navigator.canShare ? button('Condividi backup', () => ctx.run(() => exportJSON(true))) : null,
    ),
    importer,
  );
  const pdfPanel = panel(
    heading('Farmaci assunti', 'PDF A4 con nome, dosaggio e posologia dei farmaci attivi.'),
    actions(
      button(
        'Scarica PDF',
        () =>
          ctx.run(() => {
            const file = getPDF();
            download(file, file.name);
          }),
        'secondary',
        'document',
      ),
      canShareFile(new File([], 'prova.pdf', { type: 'application/pdf' }))
        ? button('Condividi PDF', () => ctx.run(() => shareFile(getPDF())))
        : null,
    ),
  );
  const storagePanel = panel(
    heading('Installazione e memoria'),
    hint(
      'Su iPhone apri Condividi in Safari e scegli “Aggiungi alla schermata Home”. Su Android usa “Installa app” dal menu di Chrome.',
    ),
    storage,
    retry,
    hint('GestioneMedicinali 1.1.0 · Fuso orario Europe/Rome'),
  );
  return [
    title('Impostazioni', 'Dati personali e preferenze del tuo archivio.'),
    f,
    ...(ctx.easy
      ? [pdfPanel, details('Backup e memoria', backupPanel, storagePanel)]
      : [backupPanel, pdfPanel, storagePanel]),
  ];
}
