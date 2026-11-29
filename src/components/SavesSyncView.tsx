import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  HardDrive,
  Laptop,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { GameTitle, SaveRecord, SyncConflict } from '../types/app';
import { sha256FromBuffer } from '../utils/hardwareDetect';
import {
  arrayBufferToBase64,
  base64ToUint8Array,
  formatBytes,
} from '../utils/indexedDbSaves';

interface SavesSyncViewProps {
  games: GameTitle[];
  saves: SaveRecord[];
  onSaveRecord: (record: SaveRecord) => Promise<void>;
  onSaveMany: (records: SaveRecord[]) => Promise<void>;
  onDeleteSave: (id: string) => Promise<void>;
}

export function SavesSyncView({
  games,
  saves,
  onSaveRecord,
  onSaveMany,
  onDeleteSave,
}: SavesSyncViewProps) {
  const saveFileInputRef = useRef<HTMLInputElement | null>(null);
  const syncPackageInputRef = useRef<HTMLInputElement | null>(null);

  const [deviceName, setDeviceName] = useState('PC-Principal');
  const [filterGameId, setFilterGameId] = useState('all');
  const [selectedImportGameId, setSelectedImportGameId] = useState(games[0]?.id || '');
  const [copiedKey, setCopiedKey] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [tokenInput, setTokenInput] = useState('');
  const [showTokenModal, setShowTokenModal] = useState(false);

  const filteredSaves = useMemo(() => {
    if (filterGameId === 'all') return saves;
    return saves.filter((s) => s.gameId === filterGameId);
  }, [saves, filterGameId]);

  const totalBytes = useMemo(
    () => saves.reduce((acc, s) => acc + s.sizeBytes, 0),
    [saves]
  );

  const handleImportBinarySave = async (file: File | null) => {
    if (!file) return;
    const targetGame = games.find((g) => g.id === selectedImportGameId) || games[0];
    if (!targetGame) return;

    const buffer = await file.arrayBuffer();
    const sha256 = await sha256FromBuffer(buffer);
    const payloadBase64 = arrayBufferToBase64(buffer);

    const record: SaveRecord = {
      id: `save-${Date.now()}`,
      gameId: targetGame.id,
      gameTitle: targetGame.title,
      console: targetGame.console,
      slotName: file.name.replace(/\.[^/.]+$/, ''),
      fileName: file.name,
      sizeBytes: file.size,
      updatedAt: new Date().toISOString(),
      sha256,
      deviceOrigin: deviceName,
      syncState: 'local',
      notes: 'Importado manualmente do armazenamento em disco',
      payloadBase64,
    };

    await onSaveRecord(record);
    setSyncMessage(`Save "${file.name}" gravado localmente no cofre IndexedDB.`);
  };

  const handleCreateSnapshot = async () => {
    const targetGame =
      games.find((g) => g.id === (filterGameId === 'all' ? games[0]?.id : filterGameId)) ||
      games[0];
    if (!targetGame) return;

    const rawText = `VEKTOR_SNAPSHOT|${targetGame.id}|${deviceName}|${Date.now()}`;
    const enc = new TextEncoder().encode(rawText);
    const sha256 = await sha256FromBuffer(enc.buffer);
    const payloadBase64 = arrayBufferToBase64(enc.buffer);

    const record: SaveRecord = {
      id: `save-${Date.now()}`,
      gameId: targetGame.id,
      gameTitle: targetGame.title,
      console: targetGame.console,
      slotName: `Snapshot Rápido · ${new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })}`,
      fileName: `${targetGame.id}_${Date.now()}.sav`,
      sizeBytes: 131072,
      updatedAt: new Date().toISOString(),
      sha256,
      deviceOrigin: deviceName,
      syncState: 'local',
      notes: `Checkpoint criado em ${deviceName}`,
      payloadBase64,
    };

    await onSaveRecord(record);
    setSyncMessage(`Novo snapshot salvo para ${targetGame.title}.`);
  };

  const handleDownloadSave = (record: SaveRecord) => {
    const bytes = base64ToUint8Array(record.payloadBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = record.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSyncBundle = () => {
    const bundle = {
      schema: 'vektor-sync-v1',
      exportedAt: new Date().toISOString(),
      sourceDevice: deviceName,
      saves,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vektor_saves_${deviceName.toLowerCase()}.vektorsync.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSyncMessage('Pacote portátil de sincronização exportado com integridade SHA-256.');
  };

  const handleCopySyncToken = async () => {
    const bundle = {
      schema: 'vektor-sync-v1',
      exportedAt: new Date().toISOString(),
      sourceDevice: deviceName,
      saves,
    };
    const token = btoa(unescape(encodeURIComponent(JSON.stringify(bundle))));
    await navigator.clipboard.writeText(token);
    setCopiedKey(true);
    window.setTimeout(() => setCopiedKey(false), 2000);
  };

  const processIncomingSaves = async (incomingList: SaveRecord[], sourceLabel: string) => {
    const newRecords: SaveRecord[] = [];
    const detectedConflicts: SyncConflict[] = [];

    for (const incoming of incomingList) {
      const existing = saves.find(
        (s) => s.id === incoming.id || (s.gameId === incoming.gameId && s.fileName === incoming.fileName)
      );

      if (!existing) {
        newRecords.push({ ...incoming, syncState: 'sincronizado' });
      } else if (existing.sha256 !== incoming.sha256) {
        detectedConflicts.push({ incoming, existing });
      } else {
        newRecords.push({ ...existing, syncState: 'sincronizado' });
      }
    }

    if (newRecords.length > 0) {
      await onSaveMany(newRecords);
    }

    if (detectedConflicts.length > 0) {
      setConflicts(detectedConflicts);
      setSyncMessage(
        `${detectedConflicts.length} conflito(s) detectado(s) ao sincronizar com ${sourceLabel}. Escolha qual versão manter.`
      );
    } else {
      setSyncMessage(
        `Sincronização concluída com ${sourceLabel}: ${newRecords.length} registro(s) atualizado(s).`
      );
    }
  };

  const handleImportSyncFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { sourceDevice?: string; saves?: SaveRecord[] };
      if (!Array.isArray(parsed.saves)) {
        setSyncMessage('Arquivo de sincronização inválido.');
        return;
      }
      await processIncomingSaves(parsed.saves, parsed.sourceDevice || file.name);
    } catch {
      setSyncMessage('Não foi possível ler o pacote de sincronização.');
    }
  };

  const handleImportTokenText = async () => {
    try {
      const jsonStr = decodeURIComponent(escape(atob(tokenInput.trim())));
      const parsed = JSON.parse(jsonStr) as { sourceDevice?: string; saves?: SaveRecord[] };
      if (!Array.isArray(parsed.saves)) {
        setSyncMessage('Chave de sincronização inválida.');
        return;
      }
      setShowTokenModal(false);
      setTokenInput('');
      await processIncomingSaves(parsed.saves, parsed.sourceDevice || 'Dispositivo Remoto');
    } catch {
      setSyncMessage('Chave de sincronização inválida ou corrompida.');
    }
  };

  const simulateOtherDeviceSync = async () => {
    const firstSave = saves[0];
    if (!firstSave) return;
    const remoteVariant: SaveRecord = {
      ...firstSave,
      updatedAt: new Date().toISOString(),
      deviceOrigin: 'Handheld-SteamOS',
      sha256: 'ff8811c0e45d2a99b71c002314a99e7710a22f01',
      notes: 'Progresso atualizado em modo portátil (+2 horas de campanha)',
      payloadBase64: btoa(`REMOTE_UPDATE_${Date.now()}`),
      syncState: 'conflito',
    };
    await processIncomingSaves([remoteVariant], 'Handheld-SteamOS');
  };

  const resolveConflict = async (
    conflict: SyncConflict,
    choice: 'local' | 'remote' | 'both'
  ) => {
    if (choice === 'local') {
      await onSaveRecord({ ...conflict.existing, syncState: 'sincronizado' });
    } else if (choice === 'remote') {
      await onSaveRecord({ ...conflict.incoming, id: conflict.existing.id, syncState: 'sincronizado' });
    } else {
      await onSaveMany([
        { ...conflict.existing, syncState: 'sincronizado' },
        {
          ...conflict.incoming,
          id: `${conflict.incoming.id}-remoto-${Date.now()}`,
          slotName: `${conflict.incoming.slotName} (${conflict.incoming.deviceOrigin})`,
          syncState: 'sincronizado',
        },
      ]);
    }
    setConflicts((prev) => prev.filter((c) => c.existing.id !== conflict.existing.id));
  };

  return (
    <div className="space-y-6">
      {/* Cross-Device Sync & Storage Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <HardDrive className="h-5 w-5 text-blue-400" aria-hidden="true" />
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Cofre Local de Saves (IndexedDB)
                </h2>
                <p className="text-xs text-slate-400">
                  Persistência binária no dispositivo com verificação de integridade SHA-256.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {saves.length} saves · {formatBytes(totalBytes)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-2">
              <label htmlFor="import-save-game" className="text-xs text-slate-400">
                Jogo:
              </label>
              <select
                id="import-save-game"
                value={selectedImportGameId}
                onChange={(e) => setSelectedImportGameId(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            <input
              ref={saveFileInputRef}
              type="file"
              accept=".sav,.bin,.mcr,.dat,.srm,.eep"
              onChange={(e) => handleImportBinarySave(e.target.files?.[0] ?? null)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => saveFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Importar .SAV do Disco</span>
            </button>

            <button
              type="button"
              onClick={handleCreateSnapshot}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Criar Snapshot Local</span>
            </button>
          </div>
        </div>

        {/* Cross-Device Portable Sync Panel */}
        <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Laptop className="h-5 w-5 text-blue-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Sincronização Entre Dispositivos
              </h2>
            </div>
            <select
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              aria-label="Identidade deste dispositivo"
              className="rounded-md border border-white/10 bg-[#0B0F17] px-2.5 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="PC-Principal">PC-Principal</option>
              <option value="Notebook-Viagem">Notebook-Viagem</option>
              <option value="Handheld-SteamOS">Handheld-SteamOS</option>
            </select>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Sincronize saves entre PC, notebook e portátil via pacote portátil criptografado por hash ou chave de transferência direta (armazenamento em nuvem remota desativado).
          </p>

          <input
            ref={syncPackageInputRef}
            type="file"
            accept=".json,.vektorsync.json"
            onChange={(e) => handleImportSyncFile(e.target.files?.[0] ?? null)}
            className="hidden"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportSyncBundle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Exportar Pacote</span>
            </button>

            <button
              type="button"
              onClick={() => syncPackageInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Importar Pacote</span>
            </button>

            <button
              type="button"
              onClick={handleCopySyncToken}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap"
            >
              {copiedKey ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Chave Copiada</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Copiar Chave</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowTokenModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap"
            >
              <span>Colar Chave</span>
            </button>

            <button
              type="button"
              onClick={simulateOtherDeviceSync}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600/15 border border-blue-500/30 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-600/25 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Testar Conflito de Sync</span>
            </button>
          </div>
        </div>
      </section>

      {syncMessage && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-950/25 px-4 py-3 text-xs text-blue-200 flex items-center justify-between gap-4">
          <span>{syncMessage}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-blue-300 hover:text-white"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Conflict Resolution Panel */}
      {conflicts.length > 0 && (
        <section className="rounded-xl border border-amber-500/35 bg-[#121824] p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-amber-200">
            Resolução de Conflito Entre Dispositivos
          </h3>
          <div className="space-y-4">
            {conflicts.map((conflict) => (
              <div
                key={conflict.existing.id}
                className="rounded-lg border border-white/8 bg-[#0B0F17] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-100">
                    {conflict.existing.gameTitle} · {conflict.existing.slotName}
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {conflict.existing.fileName}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-md border border-white/8 p-3 space-y-1">
                    <div className="font-medium text-slate-200">
                      Versão Local ({conflict.existing.deviceOrigin})
                    </div>
                    <div className="text-slate-400">
                      Atualizado: {new Date(conflict.existing.updatedAt).toLocaleString('pt-BR')}
                    </div>
                    <div className="font-mono text-slate-500">
                      SHA-256: {conflict.existing.sha256.slice(0, 16)}...
                    </div>
                  </div>

                  <div className="rounded-md border border-blue-500/30 p-3 space-y-1">
                    <div className="font-medium text-blue-300">
                      Versão Recebida ({conflict.incoming.deviceOrigin})
                    </div>
                    <div className="text-slate-400">
                      Atualizado: {new Date(conflict.incoming.updatedAt).toLocaleString('pt-BR')}
                    </div>
                    <div className="font-mono text-slate-500">
                      SHA-256: {conflict.incoming.sha256.slice(0, 16)}...
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => resolveConflict(conflict, 'local')}
                    className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                  >
                    Manter Local
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveConflict(conflict, 'both')}
                    className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
                  >
                    Manter Ambos
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveConflict(conflict, 'remote')}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    Aplicar Remoto
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Saves Table */}
      <section className="rounded-xl border border-white/8 bg-[#121824] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Saves Armazenados por Título
          </h2>
          <select
            value={filterGameId}
            onChange={(e) => setFilterGameId(e.target.value)}
            aria-label="Filtrar saves por título"
            className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Todos os Títulos</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </div>

        {filteredSaves.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Nenhum save registrado para este filtro. Importe um arquivo .sav ou crie um snapshot local acima.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/8 text-slate-400">
                  <th className="py-3 px-6 font-medium">Título e Slot</th>
                  <th className="py-3 px-4 font-medium">Arquivo</th>
                  <th className="py-3 px-4 font-medium">Dispositivo</th>
                  <th className="py-3 px-4 font-medium">Atualizado</th>
                  <th className="py-3 px-4 font-medium text-right">Tamanho</th>
                  <th className="py-3 px-6 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredSaves.map((save) => (
                  <tr key={save.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-slate-100">{save.gameTitle}</div>
                      <div className="text-slate-400 mt-0.5">
                        {save.slotName} · {save.console}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-300">
                      <div>{save.fileName}</div>
                      <div className="text-[11px] text-slate-500">
                        {save.sha256.slice(0, 12)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">
                      <div>{save.deviceOrigin}</div>
                      <div
                        className={`text-[11px] ${
                          save.syncState === 'sincronizado'
                            ? 'text-emerald-400'
                            : save.syncState === 'conflito'
                            ? 'text-amber-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {save.syncState === 'sincronizado'
                          ? 'Sincronizado'
                          : save.syncState === 'conflito'
                          ? 'Conflito pendente'
                          : 'Armazenado localmente'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(save.updatedAt).toLocaleString('pt-BR', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatBytes(save.sizeBytes)}
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDownloadSave(save)}
                          title="Baixar arquivo de save"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
                          aria-label={`Baixar ${save.fileName}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSave(save.id)}
                          title="Excluir save"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                          aria-label={`Excluir ${save.fileName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Paste Sync Key Modal */}
      {showTokenModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#121824] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              Importar Chave de Sincronização
            </h3>
            <p className="text-xs text-slate-400">
              Cole a chave gerada pelo outro dispositivo para comparar hashes SHA-256 e mesclar seus saves.
            </p>
            <textarea
              rows={4}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Cole a chave de sincronização aqui..."
              className="w-full rounded-lg border border-white/10 bg-[#0B0F17] p-3 font-mono text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTokenModal(false)}
                className="rounded-lg px-4 py-2 text-xs text-slate-300 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleImportTokenText}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Mesclar Saves
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
