import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_SHADER_UNIFORMS } from '../data/initialData';
import { GameTitle, ModItemType, ModShaderItem, ShaderUniforms } from '../types/app';
import { ShaderCanvasPreview } from './ShaderCanvasPreview';

interface ModsShadersViewProps {
  games: GameTitle[];
  mods: ModShaderItem[];
  filterGameId: string;
  onChangeFilterGameId: (id: string) => void;
  onToggleMod: (id: string) => void;
  onMovePriority: (id: string, direction: 'up' | 'down') => void;
  onDeleteMod: (id: string) => void;
  onAddMod: (mod: ModShaderItem) => void;
  onResolveConflictGroup: (conflictGroup: string) => void;
  uniforms: ShaderUniforms;
  onUpdateUniforms: (uniforms: ShaderUniforms) => void;
}

type CategoryTab = 'Todos' | ModItemType;

export function ModsShadersView({
  games,
  mods,
  filterGameId,
  onChangeFilterGameId,
  onToggleMod,
  onMovePriority,
  onDeleteMod,
  onAddMod,
  onResolveConflictGroup,
  uniforms,
  onUpdateUniforms,
}: ModsShadersViewProps) {
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('Todos');
  const [isAddOpen, setIsAddOpen] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [newName, setNewName] = useState('');
  const [newGameId, setNewGameId] = useState<string>('all');
  const [newType, setNewType] = useState<ModItemType>('Shader');
  const [newAuthor, setNewAuthor] = useState('LocalUser');
  const [newFileName, setNewFileName] = useState('custom_preset.glsl');
  const [newSizeMb, setNewSizeMb] = useState(1.2);
  const [newDesc, setNewDesc] = useState('');

  const sortedMods = useMemo(() => {
    return [...mods]
      .sort((a, b) => a.priority - b.priority)
      .filter((m) => {
        if (filterGameId !== 'all' && m.gameId !== filterGameId && m.gameId !== 'all') {
          return false;
        }
        if (categoryTab !== 'Todos' && m.type !== categoryTab) {
          return false;
        }
        return true;
      });
  }, [mods, filterGameId, categoryTab]);

  // Detect active conflict groups
  const activeConflicts = useMemo(() => {
    const counts = new Map<string, ModShaderItem[]>();
    for (const m of mods) {
      if (m.enabled && m.conflictGroup) {
        const list = counts.get(m.conflictGroup) || [];
        list.push(m);
        counts.set(m.conflictGroup, list);
      }
    }
    return Array.from(counts.entries())
      .filter(([, list]) => list.length > 1)
      .map(([group, list]) => ({ group, items: list }));
  }, [mods]);

  const enabledShaders = useMemo(() => {
    const isShaderOn = (key: ModShaderItem['shaderKey']) =>
      mods.some((m) => m.shaderKey === key && m.enabled);
    return {
      cas: isShaderOn('cas'),
      filmic: isShaderOn('filmic'),
      bloom: isShaderOn('bloom'),
      crt: isShaderOn('crt'),
    };
  }, [mods]);

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    setNewFileName(file.name);
    setNewSizeMb(Number(Math.max(0.1, file.size / (1024 * 1024)).toFixed(2)));
    if (!newName.trim()) {
      setNewName(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
    }
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'glsl' || ext === 'fx') {
      setNewType('Shader');
    } else if (ext === 'patch' || ext === 'pchtxt') {
      setNewType('Patch FPS/Tela');
    } else if (ext === 'pak' || ext === 'dds') {
      setNewType('Texturas HD');
    }
  };

  const handleSubmitNewMod = (e: React.FormEvent) => {
    e.preventDefault();
    const maxPriority = mods.reduce((max, m) => Math.max(max, m.priority), 0);
    onAddMod({
      id: `mod-${Date.now()}`,
      gameId: newGameId,
      name: newName.trim() || 'Mod Personalizado',
      type: newType,
      author: newAuthor.trim() || 'Local',
      sizeMb: newSizeMb,
      enabled: true,
      priority: maxPriority + 1,
      description: newDesc.trim() || 'Pacote adicionado manualmente à biblioteca centralizada.',
      fileName: newFileName.trim() || 'custom_mod.pak',
    });
    setNewName('');
    setNewDesc('');
    setIsAddOpen(false);
  };

  const exportShaderPreset = () => {
    const glslHeader = [
      `// Vektor Native Shader Preset`,
      `#define SHARPNESS ${(uniforms.sharpness / 100).toFixed(2)}`,
      `#define BLOOM_INTENSITY ${(uniforms.bloom / 100).toFixed(2)}`,
      `#define CONTRAST ${(uniforms.contrast / 100).toFixed(2)}`,
      `#define SATURATION ${(uniforms.saturation / 100).toFixed(2)}`,
      `#define CRT_SCANLINES ${(uniforms.scanlines / 100).toFixed(2)}`,
      `#define WARMTH ${(uniforms.warmth / 100).toFixed(2)}`,
    ].join('\n');

    const blob = new Blob([glslHeader], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vektor_shader_preset.glsl';
    a.click();
    URL.revokeObjectURL(url);
  };

  const gameNameById = (id: string) => {
    if (id === 'all') return 'Global (Todos os Títulos)';
    return games.find((g) => g.id === id)?.title || id;
  };

  return (
    <div className="space-y-6">
      {/* Conflict Alerts */}
      {activeConflicts.map((conflict) => (
        <div
          key={conflict.group}
          className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-amber-200">
                Conflito de Sobreposição Detectado
              </div>
              <div className="text-xs text-amber-300/80">
                Os pacotes{' '}
                {conflict.items.map((item) => `"${item.name}"`).join(' e ')}{' '}
                modificam os mesmos arquivos de textura simultaneamente.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onResolveConflictGroup(conflict.group)}
            className="rounded-lg bg-amber-500/20 border border-amber-500/40 px-3.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0"
          >
            Manter Prioridade Maior
          </button>
        </div>
      ))}

      {/* Top Filter & Action Toolbar */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filterGameId}
            onChange={(e) => onChangeFilterGameId(e.target.value)}
            aria-label="Filtrar mods por jogo"
            className="rounded-lg border border-white/10 bg-[#121824] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Todos os Títulos</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-[#121824] p-1 border border-white/8 overflow-x-auto">
            {(['Todos', 'Texturas HD', 'Patch FPS/Tela', 'Shader'] as CategoryTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setCategoryTab(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  categoryTab === tab
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Instalar Mod ou Shader</span>
        </button>
      </section>

      {/* Main Split: Left Load Order List, Right Live Shader Lab */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Load Order & Library */}
        <section className="xl:col-span-7 rounded-xl border border-white/8 bg-[#121824] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Ordem de Carregamento Centralizada
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Pacotes no topo têm prioridade em substituições de arquivos e shaders.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {sortedMods.filter((m) => m.enabled).length} ativos
            </span>
          </div>

          {sortedMods.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Nenhum mod ou shader encontrado nesta categoria.
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {sortedMods.map((mod, index) => (
                <div
                  key={mod.id}
                  className={`p-4 flex items-start justify-between gap-4 transition-colors ${
                    mod.enabled ? 'bg-transparent' : 'opacity-65'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="pt-0.5">
                      <input
                        type="checkbox"
                        checked={mod.enabled}
                        onChange={() => onToggleMod(mod.id)}
                        aria-label={`Ativar ou desativar ${mod.name}`}
                        className="h-4 w-4 rounded accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-mono text-[11px] tabular-nums text-slate-500">
                          #{String(mod.priority).padStart(2, '0')}
                        </span>
                        <h3 className="text-sm font-medium text-slate-100">
                          {mod.name}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        <span>{mod.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{gameNameById(mod.gameId)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{mod.sizeMb} MB</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500">{mod.fileName}</span>
                      </div>

                      <p className="text-xs text-slate-500 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onMovePriority(mod.id, 'up')}
                      title="Aumentar prioridade"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100 disabled:opacity-30"
                      aria-label={`Mover ${mod.name} para cima`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === sortedMods.length - 1}
                      onClick={() => onMovePriority(mod.id, 'down')}
                      title="Diminuir prioridade"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100 disabled:opacity-30"
                      aria-label={`Mover ${mod.name} para baixo`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMod(mod.id)}
                      title="Remover pacote"
                      className="rounded-md p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                      aria-label={`Remover ${mod.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Shader Calibration Lab */}
        <section className="xl:col-span-5 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Calibração de Shaders ao Vivo
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Ajuste pós-processamento com visualização imediata.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateUniforms(DEFAULT_SHADER_UNIFORMS)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-slate-400 hover:bg-white/5 hover:text-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Padrão</span>
            </button>
          </div>

          <ShaderCanvasPreview
            mode="shader-lab"
            uniforms={uniforms}
            enabledShaders={enabledShaders}
          />

          <div className="space-y-3.5 pt-1">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sh-sharp" className="text-slate-300">
                  Nitidez CAS {enabledShaders.cas ? '' : '(Shader desativado)'}
                </label>
                <span className="font-mono tabular-nums text-slate-400">{uniforms.sharpness}%</span>
              </div>
              <input
                id="sh-sharp"
                type="range"
                min={0}
                max={100}
                value={uniforms.sharpness}
                onChange={(e) =>
                  onUpdateUniforms({ ...uniforms, sharpness: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sh-contrast" className="text-slate-300">
                  Contraste Fílmico ACES
                </label>
                <span className="font-mono tabular-nums text-slate-400">{uniforms.contrast}%</span>
              </div>
              <input
                id="sh-contrast"
                type="range"
                min={80}
                max={140}
                value={uniforms.contrast}
                onChange={(e) =>
                  onUpdateUniforms({ ...uniforms, contrast: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sh-sat" className="text-slate-300">
                  Saturação de Cor
                </label>
                <span className="font-mono tabular-nums text-slate-400">{uniforms.saturation}%</span>
              </div>
              <input
                id="sh-sat"
                type="range"
                min={70}
                max={140}
                value={uniforms.saturation}
                onChange={(e) =>
                  onUpdateUniforms({ ...uniforms, saturation: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sh-bloom" className="text-slate-300">
                  Bloom Atmosférico
                </label>
                <span className="font-mono tabular-nums text-slate-400">{uniforms.bloom}%</span>
              </div>
              <input
                id="sh-bloom"
                type="range"
                min={0}
                max={100}
                value={uniforms.bloom}
                onChange={(e) =>
                  onUpdateUniforms({ ...uniforms, bloom: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sh-crt" className="text-slate-300">
                  Densidade Scanlines CRT {enabledShaders.crt ? '' : '(Ative o shader CRT na lista)'}
                </label>
                <span className="font-mono tabular-nums text-slate-400">{uniforms.scanlines}%</span>
              </div>
              <input
                id="sh-crt"
                type="range"
                min={0}
                max={100}
                value={uniforms.scanlines}
                onChange={(e) =>
                  onUpdateUniforms({ ...uniforms, scanlines: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-white/8 flex justify-end">
            <button
              type="button"
              onClick={exportShaderPreset}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0E131E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Exportar Preset .GLSL</span>
            </button>
          </div>
        </section>
      </div>

      {/* Add Mod / Shader Modal */}
      {isAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitNewMod}
            className="w-full max-w-lg rounded-xl border border-white/10 bg-[#121824] overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Instalar Mod ou Shader
              </h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-white/5"
                aria-label="Fechar janela"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <input
                ref={fileRef}
                type="file"
                accept=".glsl,.fx,.pak,.zip,.patch,.pchtxt,.dds"
                onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/15 bg-[#0B0F17] py-4 text-xs text-slate-300 hover:border-blue-500/60"
              >
                <Upload className="h-4 w-4 text-blue-400" aria-hidden="true" />
                <span>Carregar arquivo local (.glsl, .pak, .patch, .zip)</span>
              </button>

              <div>
                <label htmlFor="mod-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Nome do Pacote
                </label>
                <input
                  id="mod-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: ReShade Nitidez + Texturas 4K"
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mod-game" className="block text-xs font-medium text-slate-300 mb-1">
                    Jogo Alvo
                  </label>
                  <select
                    id="mod-game"
                    value={newGameId}
                    onChange={(e) => setNewGameId(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="all">Global (Todos)</option>
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="mod-type" className="block text-xs font-medium text-slate-300 mb-1">
                    Categoria
                  </label>
                  <select
                    id="mod-type"
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as ModItemType)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="Shader">Shader</option>
                    <option value="Texturas HD">Texturas HD</option>
                    <option value="Patch FPS/Tela">Patch FPS/Tela</option>
                    <option value="Gameplay">Gameplay</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mod-file" className="block text-xs font-medium text-slate-300 mb-1">
                    Arquivo
                  </label>
                  <input
                    id="mod-file"
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="mod-author" className="block text-xs font-medium text-slate-300 mb-1">
                    Autor
                  </label>
                  <input
                    id="mod-author"
                    type="text"
                    value={newAuthor}
                    onChange={(e) => setNewAuthor(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mod-desc" className="block text-xs font-medium text-slate-300 mb-1">
                  Descrição
                </label>
                <textarea
                  id="mod-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="O que este mod ou shader altera..."
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/8 bg-[#0E131E]">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="rounded-lg px-4 py-2 text-xs text-slate-300 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Adicionar à Biblioteca
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
