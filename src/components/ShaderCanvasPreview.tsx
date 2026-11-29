import { useEffect, useRef, useState } from 'react';
import { SHADER_PREVIEW_IMAGE } from '../data/initialData';
import { ShaderUniforms } from '../types/app';

interface ShaderCanvasPreviewProps {
  mode: 'comparison' | 'shader-lab';
  resolutionScale?: number;
  upscaler?: string;
  uniforms: ShaderUniforms;
  enabledShaders: {
    cas: boolean;
    filmic: boolean;
    bloom: boolean;
    crt: boolean;
  };
}

export function ShaderCanvasPreview({
  mode,
  resolutionScale = 3,
  upscaler = 'AMD FSR 3',
  uniforms,
  enabledShaders,
}: ShaderCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [splitPercent, setSplitPercent] = useState(52);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = SHADER_PREVIEW_IMAGE;
    img.onload = () => {
      imageRef.current = img;
      setImageLoaded(true);
    };
    img.onerror = () => {
      setImageFailed(true);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || !imageLoaded) return;

    const width = 960;
    const height = 540;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const splitX = mode === 'comparison' ? Math.round((splitPercent / 100) * width) : 0;

    // 1. Left side (Original Console Low-Res Render) when in comparison mode
    if (mode === 'comparison' && splitX > 0) {
      const offscreen = document.createElement('canvas');
      offscreen.width = 240;
      offscreen.height = 135;
      const offCtx = offscreen.getContext('2d');
      if (offCtx) {
        offCtx.drawImage(img, 0, 0, offscreen.width, offscreen.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, height);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        ctx.filter = 'contrast(94%) saturate(88%)';
        ctx.drawImage(offscreen, 0, 0, width, height);
        ctx.restore();
      }
    }

    // 2. Optimized PC Render / Active Shader Pipeline
    ctx.save();
    if (mode === 'comparison') {
      ctx.beginPath();
      ctx.rect(splitX, 0, width - splitX, height);
      ctx.clip();
    }

    const contrastVal = enabledShaders.filmic ? uniforms.contrast : 100;
    const satVal = enabledShaders.filmic ? uniforms.saturation : 100;
    const warmVal = enabledShaders.filmic ? uniforms.warmth : 0;
    const bloomBrightness = enabledShaders.bloom ? 100 + Math.round(uniforms.bloom * 0.16) : 100;

    const filterParts = [
      `contrast(${contrastVal}%)`,
      `saturate(${satVal}%)`,
      `brightness(${bloomBrightness}%)`,
    ];
    if (warmVal > 0) {
      filterParts.push(`sepia(${Math.min(25, warmVal)}%)`);
    } else if (warmVal < 0) {
      filterParts.push(`hue-rotate(${warmVal}deg)`);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = filterParts.join(' ');
    ctx.drawImage(img, 0, 0, width, height);
    ctx.filter = 'none';

    // Simulated CAS / Sharpness micro-contrast overlay
    if (enabledShaders.cas && uniforms.sharpness > 0) {
      const sharpAlpha = (uniforms.sharpness / 100) * 0.14;
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = `rgba(255, 255, 255, ${sharpAlpha.toFixed(3)})`;
      ctx.fillRect(splitX, 0, width - splitX, height);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Simulated Atmospheric Bloom soft glow
    if (enabledShaders.bloom && uniforms.bloom > 0) {
      const bloomAlpha = (uniforms.bloom / 100) * 0.22;
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = 'blur(12px)';
      ctx.globalAlpha = bloomAlpha;
      ctx.drawImage(img, 0, 0, width, height);
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      ctx.globalCompositeOperation = 'source-over';
    }

    // Simulated CRT Scanlines
    if (enabledShaders.crt && uniforms.scanlines > 0) {
      const lineAlpha = (uniforms.scanlines / 100) * 0.45;
      ctx.fillStyle = `rgba(0, 0, 0, ${lineAlpha.toFixed(3)})`;
      for (let y = 0; y < height; y += 3) {
        ctx.fillRect(splitX, y, width - splitX, 1);
      }
    }

    ctx.restore();

    // 3. Split Divider Line in comparison mode
    if (mode === 'comparison') {
      ctx.fillStyle = '#3B82F6';
      ctx.fillRect(splitX - 1, 0, 2, height);
    }
  }, [imageLoaded, mode, splitPercent, uniforms, enabledShaders]);

  if (imageFailed) {
    return (
      <div className="aspect-video w-full rounded-xl border border-white/10 bg-[#121824] flex items-center justify-center p-6 text-sm text-slate-400">
        Pré-visualização gráfica indisponível no momento. Ajuste os parâmetros ao lado para aplicar no perfil do jogo.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#070A10]">
        <canvas
          ref={canvasRef}
          className="h-full w-full object-cover block"
          aria-label="Visualização em tempo real do pipeline gráfico e shaders"
        />

        {mode === 'comparison' && (
          <>
            <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/75 px-2.5 py-1 text-xs font-medium text-slate-200 backdrop-blur-sm">
              Original Console · 480p
            </div>
            <div className="pointer-events-none absolute top-3 right-3 rounded-md bg-black/75 px-2.5 py-1 text-xs font-medium text-blue-300 backdrop-blur-sm font-mono tabular-nums">
              Nativo PC · {resolutionScale}x · {upscaler}
            </div>
            <input
              type="range"
              min={10}
              max={90}
              value={splitPercent}
              onChange={(e) => setSplitPercent(Number(e.target.value))}
              aria-label="Divisor de comparação entre saída original do console e renderização otimizada no PC"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
            <div
              className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-blue-400 bg-[#0B0F17]/90 text-xs font-mono text-blue-300 shadow-lg"
              style={{ left: `${splitPercent}%` }}
            >
              ↔
            </div>
          </>
        )}
      </div>

      {mode === 'comparison' && (
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Arraste horizontalmente sobre a imagem para comparar nitidez e reconstrução.</span>
          <span className="font-mono tabular-nums text-slate-500">Divisor: {splitPercent}%</span>
        </div>
      )}
    </div>
  );
}
