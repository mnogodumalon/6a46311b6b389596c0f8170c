import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTermine } from '@/lib/enrich';
import type { EnrichedTermine } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { format, parseISO, isToday, isBefore, startOfDay, isAfter } from 'date-fns';
import { de } from 'date-fns/locale';
import { useState, useMemo, useCallback } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  IconAlertCircle, IconTool, IconRefresh, IconCheck, IconCalendar,
  IconClock, IconPlus, IconUserCheck, IconX, IconUsers,
} from '@tabler/icons-react';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { TermineDialog } from '@/components/dialogs/TermineDialog';
import { PatientenDialog } from '@/components/dialogs/PatientenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import {
  CalendarWidget,
  CalendarSkeleton,
  type CalendarEvent,
  type CalendarTone,
} from '@/components/widgets/CalendarWidget';
import {
  RecordOverlay,
  RecordHeader,
  RecordSection,
  RecordField,
  RecordAttachments,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';

const APPGROUP_ID = '6a46311b6b389596c0f8170c';
const REPAIR_ENDPOINT = '/claude/build/repair';

type OverlayItem = { type: 'termin'; id: string } | { type: 'patient'; id: string };

export default function DashboardOverview() {
  const clock = useClock();
  const {
    patienten, setPatienten, termine, setTermine,
    patientenMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedTermine = enrichTermine(termine, { patientenMap });

  // --- state ---
  const [createTerminOpen, setCreateTerminOpen] = useState(false);
  const [editTermin, setEditTermin] = useState<EnrichedTermine | null>(null);
  const [createTerminDefaults, setCreateTerminDefaults] = useState<Record<string, unknown>>({});
  const [createPatientOpen, setCreatePatientOpen] = useState(false);
  const overlay = useRecordOverlayStack<OverlayItem>();

  // --- derived data ---
  const today = startOfDay(clock);

  const todayTermine = useMemo(
    () => enrichedTermine.filter(t => t.fields.datum_uhrzeit && isToday(parseISO(t.fields.datum_uhrzeit))),
    [enrichedTermine, clock],
  );

  const unbestaetigtTermine = useMemo(
    () => enrichedTermine.filter(t => t.fields.datum_uhrzeit
      && !isBefore(parseISO(t.fields.datum_uhrzeit), today)
      && t.fields.status?.key === 'angefragt'),
    [enrichedTermine, today],
  );

  const naechsterTermin = useMemo(() => {
    const upcoming = enrichedTermine
      .filter(t => t.fields.datum_uhrzeit && isAfter(parseISO(t.fields.datum_uhrzeit), clock))
      .sort((a, b) => (a.fields.datum_uhrzeit ?? '').localeCompare(b.fields.datum_uhrzeit ?? ''));
    return upcoming[0] ?? null;
  }, [enrichedTermine, clock]);

  // --- shared advance helper ---
  const confirmTermin = useCallback(async (t: EnrichedTermine) => {
    const prev = t.fields.status;
    setTermine(ts => ts.map(x => x.record_id === t.record_id
      ? { ...x, fields: { ...x.fields, status: { key: 'bestaetigt', label: 'Bestätigt' } } }
      : x));
    try {
      await LivingAppsService.updateTermineEntry(t.record_id, { status: 'bestaetigt' });
      undoToast(`${t.patientName || 'Termin'} bestätigt`, async () => {
        setTermine(ts => ts.map(x => x.record_id === t.record_id
          ? { ...x, fields: { ...x.fields, status: prev } }
          : x));
        await LivingAppsService.updateTermineEntry(t.record_id, { status: prev?.key ?? undefined });
      });
    } catch {
      fetchAll();
    }
  }, [setTermine, fetchAll]);

  const absageTermin = useCallback(async (t: EnrichedTermine) => {
    const prev = t.fields.status;
    setTermine(ts => ts.map(x => x.record_id === t.record_id
      ? { ...x, fields: { ...x.fields, status: { key: 'abgesagt', label: 'Abgesagt' } } }
      : x));
    try {
      await LivingAppsService.updateTermineEntry(t.record_id, { status: 'abgesagt' });
      undoToast(`Termin abgesagt`, async () => {
        setTermine(ts => ts.map(x => x.record_id === t.record_id
          ? { ...x, fields: { ...x.fields, status: prev } }
          : x));
        await LivingAppsService.updateTermineEntry(t.record_id, { status: prev?.key ?? undefined });
      });
    } catch {
      fetchAll();
    }
  }, [setTermine, fetchAll]);

  // --- calendar events ---
  const statusTone = (key?: string): CalendarTone => {
    if (key === 'bestaetigt') return 'success';
    if (key === 'abgesagt') return 'destructive';
    if (key === 'angefragt') return 'warning';
    return 'default';
  };

  const events = useMemo<CalendarEvent[]>(() =>
    enrichedTermine
      .filter(t => !!t.fields.datum_uhrzeit)
      .map(t => ({
        id: `termin:${t.record_id}`,
        start: t.fields.datum_uhrzeit!,
        title: t.patientName || 'Patient',
        subtitle: t.fields.behandlungsart?.label ?? t.fields.therapeut ?? undefined,
        tone: statusTone(t.fields.status?.key),
      })),
    [enrichedTermine],
  );

  // --- calendar callbacks ---
  const onEventClick = useCallback((ev: CalendarEvent) => {
    const id = ev.id.split(':')[1] ?? '';
    overlay.replace({ type: 'termin', id });
  }, [overlay]);

  const onEmptyClick = useCallback((date: Date) => {
    const formatted = format(date, "yyyy-MM-dd'T'HH:mm");
    setCreateTerminDefaults({ datum_uhrzeit: formatted });
    setCreateTerminOpen(true);
  }, []);

  const onEventDrop = useCallback(async (eventId: string, newStart: string) => {
    const id = eventId.split(':')[1] ?? '';
    const t = termine.find(x => x.record_id === id);
    if (!t) return;
    const prevStart = t.fields.datum_uhrzeit;
    setTermine(ts => ts.map(x => x.record_id === id
      ? { ...x, fields: { ...x.fields, datum_uhrzeit: newStart } }
      : x));
    try {
      await LivingAppsService.updateTermineEntry(id, { datum_uhrzeit: newStart });
      undoToast('Termin verschoben', async () => {
        setTermine(ts => ts.map(x => x.record_id === id
          ? { ...x, fields: { ...x.fields, datum_uhrzeit: prevStart } }
          : x));
        await LivingAppsService.updateTermineEntry(id, { datum_uhrzeit: prevStart ?? undefined });
      });
    } catch {
      fetchAll();
    }
  }, [termine, setTermine, fetchAll]);

  // --- overlay record lookup ---
  const overlayTermin = overlay.top?.type === 'termin'
    ? enrichedTermine.find(t => t.record_id === overlay.top!.id) ?? null
    : null;
  const overlayPatient = overlay.top?.type === 'patient'
    ? patienten.find(p => p.record_id === overlay.top!.id) ?? null
    : null;

  // --- hero: unbestaetigte Termine ---
  const heroTermin = unbestaetigtTermine[0] ?? null;
  const heroNames = namen(unbestaetigtTermine.map(t => t.patientName || '').filter(Boolean));

  // --- context line ---
  const contextLine = useMemo(() => {
    if (todayTermine.length === 0) return 'Heute sind keine Termine geplant.';
    const names = namen(todayTermine.map(t => t.patientName || '').filter(Boolean));
    return `Heute kommen ${names}.`;
  }, [todayTermine]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const terminOptions = LOOKUP_OPTIONS['termine'];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground truncate">
            {gruss(clock)}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">{contextLine}</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button size="sm" variant="outline" onClick={() => setCreatePatientOpen(true)}>
            <IconUsers size={14} className="mr-1 shrink-0" />
            <span className="hidden sm:inline">Neuer Patient</span>
            <span className="sm:hidden">Patient</span>
          </Button>
          <Button size="sm" onClick={() => { setCreateTerminDefaults({}); setCreateTerminOpen(true); }}>
            <IconPlus size={14} className="mr-1 shrink-0" />
            <span className="hidden sm:inline">Neuer Termin</span>
            <span className="sm:hidden">Termin</span>
          </Button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          heroTermin && unbestaetigtTermine.length > 0 ? (
            <HeroBanner
              icon={<IconAlertCircle size={18} />}
              tone="warning"
              action={{
                label: 'Jetzt bestätigen',
                onClick: () => confirmTermin(heroTermin),
              }}
            >
              <b>{heroNames}</b>{' '}
              {unbestaetigtTermine.length === 1 ? 'wartet auf Bestätigung' : 'warten auf Bestätigung'}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Heute"
              value={todayTermine.length}
              icon={<IconCalendar size={16} className="shrink-0" />}
              tone={todayTermine.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Unbestätigt"
              value={unbestaetigtTermine.length}
              icon={<IconClock size={16} className="shrink-0" />}
              tone={unbestaetigtTermine.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Patienten"
              value={patienten.length}
              icon={<IconUsers size={16} className="shrink-0" />}
              tone="default"
            />
          </StatStrip>
        }
        primary={
          <CalendarWidget
            events={events}
            locale={de}
            defaultView="week"
            weekDays={5}
            dayStartHour={7}
            dayEndHour={20}
            dragSnapMinutes={15}
            onEventClick={onEventClick}
            onEmptyClick={onEmptyClick}
            onEventDrop={onEventDrop}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute & Unbestätigt"
              icon={<IconClock size={14} className="shrink-0" />}
              items={[
                ...todayTermine.map(t => ({
                  id: t.record_id,
                  title: t.patientName || 'Patient',
                  secondLine: (
                    <>
                      <span className={
                        t.fields.status?.key === 'bestaetigt' ? 'text-success font-medium'
                        : t.fields.status?.key === 'abgesagt' ? 'text-destructive font-medium'
                        : 'text-amber-600 font-medium'
                      }>
                        {t.fields.status?.label ?? 'Angefragt'}
                      </span>
                      {t.fields.datum_uhrzeit && (
                        <span className="text-muted-foreground">
                          {' · '}{format(parseISO(t.fields.datum_uhrzeit), 'HH:mm', { locale: de })}
                        </span>
                      )}
                      {t.fields.behandlungsart?.label && (
                        <span className="text-muted-foreground"> · {t.fields.behandlungsart.label}</span>
                      )}
                    </>
                  ),
                  action: t.fields.status?.key === 'angefragt'
                    ? { label: <><IconUserCheck size={12} className="inline mr-1" />Bestätigen</>, onClick: () => confirmTermin(t) }
                    : undefined,
                })),
                ...unbestaetigtTermine
                  .filter(t => !isToday(parseISO(t.fields.datum_uhrzeit ?? '')))
                  .map(t => ({
                    id: t.record_id,
                    title: t.patientName || 'Patient',
                    secondLine: (
                      <>
                        <span className="text-amber-600 font-medium">Angefragt</span>
                        {t.fields.datum_uhrzeit && (
                          <span className="text-muted-foreground">
                            {' · '}{format(parseISO(t.fields.datum_uhrzeit), 'dd.MM. HH:mm', { locale: de })}
                          </span>
                        )}
                      </>
                    ),
                    action: { label: <><IconUserCheck size={12} className="inline mr-1" />Bestätigen</>, onClick: () => confirmTermin(t) },
                  })),
              ]}
              onItemClick={id => overlay.replace({ type: 'termin', id })}
              empty={{
                text: naechsterTermin
                  ? `Nächster Termin: ${naechsterTermin.patientName || 'Patient'} am ${format(parseISO(naechsterTermin.fields.datum_uhrzeit!), 'dd.MM. HH:mm', { locale: de })}`
                  : 'Keine ausstehenden Termine.',
                action: { label: <><IconPlus size={14} className="inline mr-1" />Termin anlegen</>, onClick: () => { setCreateTerminDefaults({}); setCreateTerminOpen(true); } },
              }}
            />
            <WorkList
              title="Patienten"
              icon={<IconUsers size={14} className="shrink-0" />}
              items={patienten.slice(0, 8).map(p => ({
                id: p.record_id,
                title: `${p.fields.vorname ?? ''} ${p.fields.nachname ?? ''}`.trim() || 'Patient',
                secondLine: p.fields.telefon
                  ? <span className="text-muted-foreground">{p.fields.telefon}</span>
                  : p.fields.email
                    ? <span className="text-muted-foreground">{p.fields.email}</span>
                    : undefined,
              }))}
              onItemClick={id => overlay.replace({ type: 'patient', id })}
              empty={{
                text: 'Noch keine Patienten angelegt.',
                action: { label: <><IconPlus size={14} className="inline mr-1" />Patient aufnehmen</>, onClick: () => setCreatePatientOpen(true) },
              }}
            />
          </>
        }
      />

      {/* Termin-Overlay */}
      <RecordOverlay
        open={overlay.open && overlay.top?.type === 'termin'}
        onClose={overlay.close}
        onEdit={overlayTermin ? () => setEditTermin(overlayTermin) : undefined}
        onBack={overlay.canGoBack ? overlay.pop : undefined}
        footer={
          overlayTermin && overlayTermin.fields.status?.key === 'angefragt' ? (
            <div className="flex gap-2">
              <button
                type="button"
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-9 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-sm font-medium transition-colors hover:bg-primary/90"
                onClick={() => {
                  if (overlayTermin) confirmTermin(overlayTermin);
                  overlay.close();
                }}
              >
                <IconUserCheck size={14} />Termin bestätigen
              </button>
              <button
                type="button"
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-9 rounded-lg border border-destructive/30 text-destructive px-3 py-1.5 text-sm font-medium transition-colors hover:bg-destructive/10"
                onClick={() => {
                  if (overlayTermin) absageTermin(overlayTermin);
                  overlay.close();
                }}
              >
                <IconX size={14} />Absagen
              </button>
            </div>
          ) : undefined
        }
      >
        {overlayTermin && (
          <>
            <RecordHeader
              title={overlayTermin.patientName || 'Patient'}
              subtitle={overlayTermin.fields.behandlungsart?.label}
              badges={
                overlayTermin.fields.status ? (
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium
                    ${overlayTermin.fields.status.key === 'bestaetigt' ? 'bg-success/10 text-success'
                    : overlayTermin.fields.status.key === 'abgesagt' ? 'bg-destructive/10 text-destructive'
                    : 'bg-amber-500/10 text-amber-700'}`}>
                    {overlayTermin.fields.status.label}
                  </span>
                ) : undefined
              }
            />
            <RecordSection title="Termin-Details">
              <RecordField label="Datum & Uhrzeit" value={overlayTermin.fields.datum_uhrzeit} format="datetime" />
              <RecordField label="Behandlungsart" value={overlayTermin.fields.behandlungsart?.label} />
              <RecordField label="Therapeut/in" value={overlayTermin.fields.therapeut} />
              <RecordField label="Notizen" value={overlayTermin.fields.terminnotizen} format="longtext" />
            </RecordSection>
            {overlayTermin.patientName && (
              <RecordSection title="Patient">
                <RecordField
                  label="Name"
                  value={overlayTermin.patientName}
                />
              </RecordSection>
            )}
            <RecordAttachments appId={APP_IDS.TERMINE} recordId={overlayTermin.record_id} />
          </>
        )}
      </RecordOverlay>

      {/* Patient-Overlay */}
      <RecordOverlay
        open={overlay.open && overlay.top?.type === 'patient'}
        onClose={overlay.close}
        onBack={overlay.canGoBack ? overlay.pop : undefined}
      >
        {overlayPatient && (
          <>
            <RecordHeader
              title={`${overlayPatient.fields.vorname ?? ''} ${overlayPatient.fields.nachname ?? ''}`.trim() || 'Patient'}
            />
            <RecordSection title="Stammdaten">
              <RecordField label="Vorname" value={overlayPatient.fields.vorname} />
              <RecordField label="Nachname" value={overlayPatient.fields.nachname} />
              <RecordField label="Geburtsdatum" value={overlayPatient.fields.geburtsdatum} format="date" />
              <RecordField label="Telefon" value={overlayPatient.fields.telefon} />
              <RecordField label="E-Mail" value={overlayPatient.fields.email} format="email" />
              <RecordField label="Notizen" value={overlayPatient.fields.notizen} format="longtext" />
            </RecordSection>
            <RecordAttachments appId={APP_IDS.PATIENTEN} recordId={overlayPatient.record_id} />
          </>
        )}
      </RecordOverlay>

      {/* Termin erstellen */}
      <TermineDialog
        open={createTerminOpen && !editTermin}
        onClose={() => { setCreateTerminOpen(false); setCreateTerminDefaults({}); }}
        onSubmit={async (fields) => {
          await LivingAppsService.createTermineEntry(fields);
          fetchAll();
        }}
        defaultValues={createTerminDefaults}
        patientenList={patienten}
        enablePhotoScan={AI_PHOTO_SCAN['Termine']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Termine']}
      />

      {/* Termin bearbeiten */}
      {editTermin && (
        <TermineDialog
          open={!!editTermin}
          onClose={() => setEditTermin(null)}
          onSubmit={async (fields) => {
            await LivingAppsService.updateTermineEntry(editTermin.record_id, fields);
            fetchAll();
          }}
          defaultValues={editTermin.fields}
          recordId={editTermin.record_id}
          patientenList={patienten}
          enablePhotoScan={AI_PHOTO_SCAN['Termine']}
          enablePhotoLocation={AI_PHOTO_LOCATION['Termine']}
        />
      )}

      {/* Patient erstellen */}
      <PatientenDialog
        open={createPatientOpen}
        onClose={() => setCreatePatientOpen(false)}
        onSubmit={async (fields) => {
          await LivingAppsService.createPatientenEntry(fields);
          fetchAll();
        }}
        enablePhotoScan={AI_PHOTO_SCAN['Patienten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Patienten']}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10 rounded-xl" />)}
      </div>
      <Skeleton className="h-[480px] rounded-2xl" />
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const [repairing, setRepairing] = useState(false);
  const [repairStatus, setRepairStatus] = useState('');
  const [repairDone, setRepairDone] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);

  const handleRepair = async () => {
    setRepairing(true);
    setRepairStatus('Reparatur wird gestartet...');
    setRepairFailed(false);

    const errorContext = JSON.stringify({
      type: 'data_loading',
      message: error.message,
      stack: (error.stack ?? '').split('\n').slice(0, 10).join('\n'),
      url: window.location.href,
    });

    try {
      const resp = await fetch(REPAIR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ appgroup_id: APPGROUP_ID, error_context: errorContext }),
      });

      if (!resp.ok || !resp.body) {
        setRepairing(false);
        setRepairFailed(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data: ')) continue;
          const content = line.slice(6);
          if (content.startsWith('[STATUS]')) {
            setRepairStatus(content.replace(/^\[STATUS]\s*/, ''));
          }
          if (content.startsWith('[DONE]')) {
            setRepairDone(true);
            setRepairing(false);
          }
          if (content.startsWith('[ERROR]') && !content.includes('Dashboard-Links')) {
            setRepairFailed(true);
          }
        }
      }
    } catch {
      setRepairing(false);
      setRepairFailed(true);
    }
  };

  if (repairDone) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center">
          <IconCheck size={22} className="text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="font-semibold text-foreground mb-1">Dashboard repariert</h3>
          <p className="text-sm text-muted-foreground max-w-xs">Das Problem wurde behoben. Bitte laden Sie die Seite neu.</p>
        </div>
        <Button size="sm" onClick={() => window.location.reload()}>
          <IconRefresh size={14} className="mr-1" />Neu laden
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          {repairing ? repairStatus : error.message}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={repairing}>Erneut versuchen</Button>
        <Button size="sm" onClick={handleRepair} disabled={repairing}>
          {repairing
            ? <span className="inline-block w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin mr-1" />
            : <IconTool size={14} className="mr-1" />}
          {repairing ? 'Reparatur läuft...' : 'Dashboard reparieren'}
        </Button>
      </div>
      {repairFailed && <p className="text-sm text-destructive">Automatische Reparatur fehlgeschlagen. Bitte kontaktieren Sie den Support.</p>}
    </div>
  );
}
